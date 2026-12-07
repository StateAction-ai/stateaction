// REAL RECORDING-ADMISSION E2E (SA-19 x SA-15 x SA-13 x SA-14): the
// production `next build` output served by `next start`, real Better Auth
// sessions/cookies and catalog access rows, a throwaway Postgres migrated by
// the published migrator (Next connects ONLY as the restricted
// `stateaction_app` role) and a throwaway SeaweedFS S3 holding the source
// manifest the server reads with its bounded storage reader. Operator actions
// (permission evidence, role changes) use the migration owner credential.
// Source-file reservation and final completion call the SA-13 catalog and the
// SA-19 completion helper directly: the SA-20/21 multipart routes come later,
// and no MCAP/media bytes go through the API. Not Google, native app, R2,
// Tailscale or hosted qualification.
import { freePort } from "../../../scripts/platform/free-port.mjs";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { request } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import {
  RecordingCreateSchema,
  RecordingRegistrationSchema,
  RecordingSchema,
  RecordingSealSchema,
  RecordingSourceSchema,
  RecordingSuccessSchema,
  validateValue,
} from "@stateaction/contracts";
import { startCatalogPostgres } from "../../../packages/server/test-auth/postgres.mjs";
import { findChrome, launchChrome } from "./chrome.mjs";
import { startSeaweedfs } from "./seaweedfs.mjs";
import {
  waitForGroupExit,
  leaked,
} from "../../../scripts/platform/process-wait.mjs";

const webDir = fileURLToPath(new URL("..", import.meta.url));
const serverDir = fileURLToPath(
  new URL("../../../packages/server/", import.meta.url),
);
const serverRequire = createRequire(join(serverDir, "package.json"));
const pg = serverRequire("pg");
const contractsRequire = createRequire(
  import.meta.resolve("@stateaction/contracts"),
);
const { create, fromBinary, fromJson, toBinary } =
  contractsRequire("@bufbuild/protobuf");
const { CreateBucketCommand, PutObjectCommand } =
  serverRequire("@aws-sdk/client-s3");
// Built server modules (no `server-only` entry point): the same code the
// routes run, used here only for operator and future-transport steps.
const dist = (p) => import(new URL(`dist/${p}`, `file://${serverDir}`).href);
const { STATEACTION_MOBILE_CHANNELS } = await dist(
  "admission/capture-profiles.js",
);
const { recordSourceCompletion } = await dist("admission/recordings.js");
const { s3ObjectReader } = await dist("admission/object-reader.js");
const { recordIngestPermission, revokeIngestPermission } = await dist(
  "admission/permissions.js",
);
const { reserveSourceFile, sourceObjectKey } = await dist("catalog/catalog.js");
const { hashCredentialPassword } = await dist("catalog/password.js");
const { storageClient } = await dist("storage.js");

const nextBin = createRequire(join(webDir, "package.json")).resolve(
  "next/dist/bin/next",
);
const PASSWORD = "e2e-only " + randomBytes(9).toString("base64url");
const SESSION = "better-auth.session_token";
const MiB = 1048576;
const partSizeBytes = 64n * BigInt(MiB);
const protobuf = "application/x-protobuf";
const jsonV2 = "application/vnd.stateaction.recording.v2+json";
const sha = (b) => createHash("sha256").update(b).digest("hex");

let db, s3, next, origin, users, env, owner, app, storage, deps;
let logs = "";
const evidence = {};

let ipCounter = 0;
class Jar {
  cookies = new Map();
  // TEST-ONLY simulated client address for Better Auth's per-IP limiter.
  ip = `198.51.100.${++ipCounter}`;
  apply(headers) {
    for (const line of [headers["set-cookie"] ?? []].flat()) {
      const [pair] = line.split(";");
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (/max-age=0/i.test(line) || !value) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

function call(path, { method = "GET", body, chunks, headers = {}, jar } = {}) {
  const h = { ...headers };
  if (jar?.cookies.size) h.cookie = jar.header();
  h["x-forwarded-for"] ??= jar?.ip ?? `198.51.100.${++ipCounter}`;
  return new Promise((resolve, reject) => {
    const req = request(origin + path, { method, headers: h }, (res) => {
      const received = [];
      res.on("data", (chunk) => received.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        jar?.apply(res.headers);
        const bytes = Buffer.concat(received);
        const text = bytes.toString("utf8");
        let json;
        try {
          json = JSON.parse(text);
        } catch {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          bytes,
          text,
          json,
        });
      });
    });
    req.on("error", reject);
    for (const chunk of chunks ?? []) req.write(chunk);
    req.end(body);
  });
}

/** Browser mutation: Origin + Fetch Metadata + client header + JSON. */
const browserPost = (jar, body, extra = {}) => ({
  method: "POST",
  jar,
  body: typeof body === "string" ? body : JSON.stringify(body),
  headers: {
    "content-type": "application/json",
    origin,
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "cors",
    "x-stateaction-client": "web",
    ...extra,
  },
});
/** Native mutation (the Android app): no Origin/Fetch Metadata. */
const nativePost = (jar, body) => ({
  method: "POST",
  jar,
  body: JSON.stringify(body),
  headers: {
    "content-type": "application/json",
    "x-stateaction-client": "android",
  },
});

const binaryPost = (jar, body) => ({
  method: "POST",
  jar,
  body,
  headers: {
    "content-type": protobuf,
    accept: protobuf,
    "x-stateaction-client": "android",
  },
});

function assertBinary(res, status, expectedCase) {
  assert.equal(res.status, status, res.text);
  assertNoStore(res, expectedCase);
  assert.equal(res.headers["content-type"], protobuf);
  const envelope = fromBinary(RecordingSuccessSchema, res.bytes);
  assert.match(envelope.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(envelope.data.case, expectedCase);
  return envelope.data.value;
}

function assertJsonError(res, status, code) {
  assert.equal(res.status, status, res.text);
  assertNoStore(res, code);
  assert.match(res.headers["content-type"], /^application\/json\b/);
  assert.equal(validateValue("http.error-envelope.v1", res.json).valid, true);
  assert.equal(res.json.error.code, code);
}

async function signIn(email) {
  const jar = new Jar();
  const res = await call(
    "/api/auth/sign-in/email",
    browserPost(jar, { email, password: PASSWORD }),
  );
  assert.equal(res.status, 200, `${email}: ${res.text}`);
  assert.ok(jar.cookies.get(SESSION));
  return jar;
}

function assertNoStore(res, what) {
  assert.match(String(res.headers["cache-control"]), /no-store/, what);
  assert.doesNotMatch(String(res.headers["cache-control"]), /public/, what);
}

const createBody = (clientRecordingId = randomUUID()) => ({
  clientRecordingId,
  captureFormat: "stateaction.capture.v1",
  rgbProfile: "h264_mcap_v1",
  startedAt: "2026-11-01T12:00:00Z",
  device: { model: "Pixel 9", osVersion: "16", appVersion: "0.1.0" },
});

const activeRef = async (userId) =>
  (
    await owner.query(
      "SELECT permission_ref FROM ingest_permissions WHERE owner_user_id = $1 AND status = 'active'",
      [userId],
    )
  ).rows[0]?.permission_ref;

/**
 * Registers over HTTP, then reserves the source inventory through the SA-13
 * catalog (SA-20 transport stand-in) and stores the exact manifest bytes in
 * S3. The manifest copies the server-returned collectionPermissionRef.
 */
async function prepared(
  jar,
  userId,
  {
    oversizeStored = false,
    unmatched = false,
    manual = false,
    registration,
    mcapSize,
    encodeManifest = (declaration) => Buffer.from(JSON.stringify(declaration)),
  } = {},
) {
  if (!registration) {
    const created = await call(
      "/api/v1/recordings",
      nativePost(jar, createBody()),
    );
    assert.equal(created.status, 201, created.text);
    registration = created.json.data;
  }
  const { recording, collectionPermissionRef } = registration;
  const { clientRecordingId, recordingId } = recording;
  const files = [];
  for (const role of ["source_mcap", "recorder_metadata"]) {
    const fileId = randomUUID();
    const body = Buffer.from(`${role}:${fileId}`);
    files.push({
      fileId,
      role,
      sizeBytes:
        role === "source_mcap" && mcapSize ? mcapSize : String(body.byteLength),
      sha256: sha(body),
    });
  }
  const manifest = encodeManifest({
    schema: "stateaction.recording_source.v2",
    recording_id: recordingId,
    client_recording_id: clientRecordingId,
    owner_user_id: userId,
    capture_format: "stateaction.capture.v1",
    rgb_profile: "h264_mcap_v1",
    capture_config_sha256: sha("capture-config"),
    close_status: "closed_clean",
    files: files.map((f) => ({
      file_id: f.fileId,
      role: f.role,
      required: true,
      size_bytes: f.sizeBytes,
      sha256: f.sha256,
    })),
    clock_domains: ["unix"],
    channels: (unmatched
      ? STATEACTION_MOBILE_CHANNELS.slice(0, -1)
      : STATEACTION_MOBILE_CHANNELS
    ).map(([topic, schema_name, message_encoding]) => ({
      topic,
      schema_name,
      message_encoding,
      clock_domain: "unix",
      message_count: topic === "/camera/rgb/video" ? "30" : "1",
    })),
    counts: {
      video_frames: "30",
      dropped_video_frames: "0",
      motion_events: "200",
    },
    collection_permission_ref: collectionPermissionRef,
    source_verification: "pending",
  });
  const manifestId = randomUUID();
  files.push({
    fileId: manifestId,
    role: "source_manifest",
    sizeBytes: String(manifest.byteLength),
    sha256: sha(manifest),
  });
  for (const f of files)
    await reserveSourceFile(app, {
      fileId: f.fileId,
      recordingId,
      ownerUserId: userId,
      clientUploadId: randomUUID(),
      role: f.role,
      sizeBytes: f.sizeBytes,
      sha256: f.sha256,
      required: true,
      partSizeBytes: String(partSizeBytes),
      partCount: Number(
        (BigInt(f.sizeBytes) + partSizeBytes - 1n) / partSizeBytes,
      ),
    });
  const storeManifest = (bytes = manifest) =>
    storage.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: sourceObjectKey(recordingId, manifestId, 1, "source_manifest"),
        Body: bytes,
      }),
    );
  await storeManifest(oversizeStored ? randomBytes(MiB + 1) : manifest);
  const seal = {
    files: files.map((f) => ({ ...f, required: true })),
  };
  const complete = (role) => {
    const f = files.find((x) => x.role === role);
    return recordSourceCompletion(
      manual
        ? {
            ...deps,
            config: { ...deps.config, captureRecipeSelection: "manual" },
          }
        : deps,
      { userId },
      {
        recordingId,
        fileId: f.fileId,
        expectedTransportEpoch: 1,
        observedSizeBytes: f.sizeBytes,
      },
    );
  };
  return {
    recordingId,
    clientRecordingId,
    collectionPermissionRef,
    seal,
    complete,
    manifest,
    storeManifest,
  };
}

function encodeSourceManifest({ schema: _schema, ...declaration }) {
  return toBinary(
    RecordingSourceSchema,
    fromJson(RecordingSourceSchema, {
      ...declaration,
      kind: "stateaction.recording_source",
    }),
  );
}

const admissionsOf = async (recordingId) =>
  (
    await owner.query(
      "SELECT outcome, rejection_code, source_manifest_sha256, permission_ref, clock_domains, counts FROM recording_admissions WHERE recording_id = $1",
      [recordingId],
    )
  ).rows;

const jobsOf = async (recordingId) =>
  (
    await owner.query(
      "SELECT id, state, source_manifest_sha256 FROM jobs WHERE recording_id = $1",
      [recordingId],
    )
  ).rows;

before(async () => {
  [db, s3] = await Promise.all([startCatalogPostgres(), startSeaweedfs()]);
  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    APP_ENV: "local",
    // TEST-ONLY: trust the loopback harness peer for simulated client addresses (rejected on hosted).
    AUTH_TRUSTED_PROXIES: "127.0.0.1,::1",
    DATABASE_HOST: new URL(db.appUrl).hostname,
    DATABASE_PORT: new URL(db.appUrl).port,
    DATABASE_NAME: new URL(db.appUrl).pathname.slice(1),
    APP_DB_PASSWORD: decodeURIComponent(new URL(db.appUrl).password),
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64url"),
    AUTH_LOCAL_PASSWORD: "true",
    S3_ENDPOINT: s3.endpoint,
    S3_REGION: "us-east-1",
    // External fixtures hand out a run-owned, already-created bucket.
    S3_BUCKET: s3.bucket ?? "stateaction-e2e",
    S3_ACCESS_KEY_ID: s3.accessKeyId,
    S3_SECRET_ACCESS_KEY: s3.secretAccessKey,
    PROCESSING_PROFILE_REVISION: "sa19-e2e-1",
    SUPPORTED_RGB_PROFILES: "h264_mcap_v1",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  const boot = spawnSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      "test-auth/catalog-bootstrap-cli.ts",
    ],
    {
      cwd: serverDir,
      env: {
        PATH: env.PATH,
        HOME: env.HOME,
        CATALOG_OWNER_URL: db.ownerUrl,
        AUTH_TEST_PASSWORD: PASSWORD,
      },
      encoding: "utf8",
    },
  );
  assert.equal(boot.status, 0, boot.stderr);
  users = JSON.parse(boot.stdout);
  owner = new pg.Pool({ connectionString: db.ownerUrl, max: 3 });
  app = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  const storageConfig = {
    endpoint: s3.endpoint,
    publicEndpoint: s3.endpoint,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: s3.accessKeyId,
    secretAccessKey: s3.secretAccessKey,
  };
  storage = storageClient(storageConfig, 15000);
  if (!s3.bucket)
    await storage.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
  deps = {
    pool: app,
    reader: s3ObjectReader(storageConfig),
    config: {
      processingProfileRevision: env.PROCESSING_PROFILE_REVISION,
      supportedRgbProfiles: ["h264_mcap_v1"],
    },
  };
  // A second collector (operator action, owner credential) with its own
  // recorded permission evidence, for owner isolation and role revocation.
  users.collector2 = {
    id: "sa19-collector-2",
    email: "collector2@stateaction.local",
  };
  await owner.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, 'Second Collector', $2, true)`,
    [users.collector2.id, users.collector2.email],
  );
  await owner.query(
    `INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt")
     VALUES ($1, $2, 'credential', $2, $3, now())`,
    [
      `${users.collector2.id}-credential`,
      users.collector2.id,
      await hashCredentialPassword(PASSWORD),
    ],
  );
  await owner.query(
    "INSERT INTO access (user_id, role, enabled, granted_by) VALUES ($1, 'collector', true, 'sa19-e2e-operator')",
    [users.collector2.id],
  );
  await recordIngestPermission(owner, {
    permissionRef: "sa19-e2e-c2.r1",
    ownerUserId: users.collector2.id,
    pilotScope: "sa19-e2e",
    coversCapture: true,
    coversProcessing: true,
    evidenceRef: "doc://pilot/sa19-e2e",
    recordedBy: "operator@e2e",
  });
  next = spawn(
    process.execPath,
    [nextBin, "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: webDir,
      env: { ...env, NODE_ENV: "production" },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  next.stdout.on("data", (c) => (logs += c));
  next.stderr.on("data", (c) => (logs += c));
  for (let i = 0; ; i++) {
    try {
      if ((await call("/login")).status === 200) break;
    } catch {}
    if (i > 600 || next.exitCode !== null)
      throw new Error(`next start failed:\n${logs}`);
    await sleep(100);
  }
});

after(async () => {
  if (next && next.exitCode === null) {
    try {
      process.kill(-next.pid, "SIGTERM");
    } catch {}
    await waitForGroupExit(next.pid).catch(leaked);
  }
  storage?.destroy();
  await Promise.all([owner?.end(), app?.end()]);
  await db?.stop();
  await s3?.stop();
  if (process.env.SA19_E2E_EVIDENCE)
    process.stdout.write(`SA19_E2E_EVIDENCE ${JSON.stringify(evidence)}\n`);
});

describe("recording routes on Next.js with Better Auth, catalog and S3", () => {
  test("protobuf create, seal and get interoperate with JSON and replay the same recording", async () => {
    const jar = await signIn(users.collector.email);
    const createPath = "/api/v1/recordings";
    const body = createBody();
    const encoded = toBinary(
      RecordingCreateSchema,
      create(RecordingCreateSchema, body),
    );
    const created = await call(createPath, binaryPost(jar, encoded));
    const registration = assertBinary(created, 201, "registration");
    assert.equal(
      registration.recording.clientRecordingId,
      body.clientRecordingId,
    );
    assert.equal(registration.recording.ownerUserId, users.collector.id);
    assert.equal(registration.recording.status, "registered");
    assert.equal(
      registration.collectionPermissionRef,
      await activeRef(users.collector.id),
    );

    // An additive unknown field must leave the registration digest unchanged.
    const additive = Buffer.concat([encoded, Buffer.from([0xa0, 0x06, 0x01])]);
    const binaryReplay = await call(createPath, binaryPost(jar, additive));
    assert.deepEqual(
      assertBinary(binaryReplay, 200, "registration"),
      registration,
    );
    const jsonReplay = await call(
      createPath,
      nativePost(jar, { schema: "stateaction.recording_create.v2", ...body }),
    );
    assert.equal(jsonReplay.status, 200, jsonReplay.text);
    assert.deepEqual(
      fromJson(RecordingRegistrationSchema, jsonReplay.json.data),
      registration,
    );
    const changed = create(RecordingCreateSchema, {
      ...body,
      device: { ...body.device, appVersion: "0.1.1" },
    });
    assertJsonError(
      await call(
        createPath,
        binaryPost(jar, toBinary(RecordingCreateSchema, changed)),
      ),
      409,
      "idempotency_conflict",
    );

    // The reservation limit is 100 GiB. Exercise a size above uint32 without uploading it.
    const mcapSize = "107374182400";
    const fixture = await prepared(jar, users.collector.id, {
      registration,
      mcapSize,
    });
    const path = createPath + "/" + fixture.recordingId;
    const sealPath = path + "/seal";
    const files = fixture.seal.files.map((file) => ({
      ...file,
      sizeBytes: BigInt(file.sizeBytes),
    }));
    const sendSeal = (inventory) =>
      call(
        sealPath,
        binaryPost(
          jar,
          toBinary(
            RecordingSealSchema,
            create(RecordingSealSchema, { files: inventory }),
          ),
        ),
      );
    const withMcapSize = (sizeBytes) =>
      files.map((file) =>
        file.role === "source_mcap" ? { ...file, sizeBytes } : file,
      );
    assertJsonError(
      await sendSeal(withMcapSize(9007199254740993n)),
      422,
      "invalid_request",
    );
    assertJsonError(
      await sendSeal(withMcapSize(18446744073709551615n)),
      422,
      "invalid_request",
    );

    assertJsonError(
      await sendSeal(files.map((file) => ({ ...file, required: undefined }))),
      422,
      "invalid_request",
    );

    const sealed = assertBinary(await sendSeal(files), 200, "recording");
    assert.equal(sealed.status, "sealed");
    assert.equal(
      sealed.files.find((file) => file.role === "source_mcap").sizeBytes,
      BigInt(mcapSize),
    );
    assert.deepEqual(
      assertBinary(await sendSeal([...files].reverse()), 200, "recording"),
      sealed,
    );
    const jsonSeal = await call(
      sealPath,
      nativePost(jar, { files: [...fixture.seal.files].reverse() }),
    );
    assert.equal(jsonSeal.status, 200, jsonSeal.text);
    assert.equal(jsonSeal.json.data.recordingId, fixture.recordingId);
    assertJsonError(
      await sendSeal(withMcapSize(BigInt(mcapSize) - 1n)),
      409,
      "idempotency_conflict",
    );

    const token = decodeURIComponent(jar.cookies.get(SESSION)).split(".")[0];
    await owner.query(
      `UPDATE session SET "expiresAt" = now() + interval '5 days' WHERE token = $1`,
      [token],
    );
    const fetched = await call(path, { jar, headers: { accept: protobuf } });
    assert.deepEqual(assertBinary(fetched, 200, "recording"), sealed);
    assert.ok(
      (fetched.headers["set-cookie"] ?? []).some((cookie) =>
        cookie.startsWith(SESSION + "="),
      ),
      "binary response forwards the refreshed session cookie",
    );
    const jsonFetched = await call(path, { jar, headers: { accept: jsonV2 } });
    assert.equal(jsonFetched.status, 200, jsonFetched.text);
    assert.equal(
      jsonFetched.json.data.files.find((file) => file.role === "source_mcap")
        .sizeBytes,
      mcapSize,
    );
    assert.deepEqual(fromJson(RecordingSchema, jsonFetched.json.data), sealed);

    const other = await signIn(users.collector2.email);
    assertJsonError(
      await call(path, { jar: other, headers: { accept: protobuf } }),
      404,
      "not_found",
    );
  });

  test("protobuf requests reject malformed bytes and oversized declared or streamed bodies", async () => {
    const jar = await signIn(users.collector.email);
    const path = "/api/v1/recordings";
    // The length-delimited field claims a byte that is missing from the body.
    const malformed = binaryPost(jar, Buffer.from([0x0a, 0x01]));
    assertJsonError(
      await call(path, { ...malformed, jar: undefined }),
      401,
      "unauthenticated",
    );
    assertJsonError(await call(path, malformed), 422, "invalid_request");
    const bytes = Buffer.alloc(MiB + 1);
    const oversized = binaryPost(jar, bytes);
    const declared = await call(path, {
      ...oversized,
      headers: { ...oversized.headers, "content-length": String(bytes.length) },
    });
    assertJsonError(declared, 413, "payload_too_large");
    const streamed = await call(path, {
      ...oversized,
      body: undefined,
      headers: { ...oversized.headers, "transfer-encoding": "chunked" },
      chunks: [bytes.subarray(0, MiB), bytes.subarray(MiB)],
    });
    assertJsonError(streamed, 413, "payload_too_large");
  });

  test("anonymous, bearer, cross-site and header-less requests are refused privately", async () => {
    const registrations = async () =>
      (
        await owner.query(
          "SELECT count(*)::int AS n FROM recording_registrations",
        )
      ).rows[0].n;
    const baseline = await registrations(); // the local seed's fixture row
    const anon = await call(
      "/api/v1/recordings",
      nativePost(null, createBody()),
    );
    assert.equal(anon.status, 401);
    assertNoStore(anon, "anonymous create");
    assert.equal(anon.json.error.code, "unauthenticated");
    const jar = await signIn(users.collector.email);
    const bearer = await call("/api/v1/recordings", {
      ...nativePost(jar, createBody()),
      headers: {
        ...nativePost(jar, createBody()).headers,
        authorization: "Bearer stolen",
      },
    });
    assert.equal(bearer.status, 401, "no bearer fallback on a human route");
    const crossSite = await call(
      "/api/v1/recordings",
      browserPost(jar, createBody(), { "sec-fetch-site": "cross-site" }),
    );
    assert.equal(crossSite.status, 403);
    const foreignOrigin = await call(
      "/api/v1/recordings",
      browserPost(jar, createBody(), { origin: "https://evil.example" }),
    );
    assert.equal(foreignOrigin.status, 403);
    const noHeader = await call("/api/v1/recordings", {
      method: "POST",
      jar,
      body: JSON.stringify(createBody()),
      headers: { "content-type": "application/json" },
    });
    assert.equal(noHeader.status, 403);
    const anonGet = await call(`/api/v1/recordings/${randomUUID()}`);
    assert.equal(anonGet.status, 401);
    assertNoStore(anonGet, "anonymous get");
    const staff = await signIn(users.staff.email);
    const staffCreate = await call(
      "/api/v1/recordings",
      browserPost(staff, createBody()),
    );
    assert.equal(staffCreate.status, 403, "collector role required");
    assert.equal(
      await registrations(),
      baseline,
      "no refused request registered anything",
    );
  });

  test("collector create: contract response, exact replay 200, changed request 409", async () => {
    const jar = await signIn(users.collector.email);
    const body = createBody();
    const created = await call("/api/v1/recordings", browserPost(jar, body));
    assert.equal(created.status, 201, created.text);
    assertNoStore(created, "create");
    assert.equal(
      validateValue("http.success-envelope.v1", created.json).valid,
      true,
    );
    assert.equal(
      validateValue("http.recording-registration.v1", created.json.data).valid,
      true,
    );
    const { recording, collectionPermissionRef } = created.json.data;
    assert.equal(recording.ownerUserId, users.collector.id);
    assert.equal(recording.status, "registered");
    assert.equal(collectionPermissionRef, await activeRef(users.collector.id));
    // Identical replay, different whitespace/key order, native client.
    const pretty = JSON.stringify(
      {
        device: body.device,
        startedAt: body.startedAt,
        rgbProfile: body.rgbProfile,
        captureFormat: body.captureFormat,
        clientRecordingId: body.clientRecordingId,
      },
      null,
      2,
    );
    const replay = await call("/api/v1/recordings", {
      ...nativePost(jar, {}),
      body: pretty,
    });
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.json.data.recording.recordingId, recording.recordingId);
    const changed = await call(
      "/api/v1/recordings",
      nativePost(jar, {
        ...body,
        device: { ...body.device, appVersion: "0.1.1" },
      }),
    );
    assert.equal(changed.status, 409);
    assert.equal(changed.json.error.code, "idempotency_conflict");
    const spelled = await call(
      "/api/v1/recordings",
      nativePost(jar, { ...body, startedAt: "2026-11-01T12:00:00.000Z" }),
    );
    assert.equal(spelled.status, 409, "the digest is over the request value");
    // The client cannot inject owner or permission authority.
    const smuggled = await call(
      "/api/v1/recordings",
      nativePost(jar, { ...createBody(), ownerUserId: users.collector2.id }),
    );
    assert.equal(smuggled.status, 422);
    const fetched = await call(`/api/v1/recordings/${recording.recordingId}`, {
      jar,
    });
    assert.equal(fetched.status, 200);
    assertNoStore(fetched, "get");
    assert.equal(
      validateValue("http.recording.v1", fetched.json.data).valid,
      true,
    );
    evidence.create = {
      status: created.status,
      replay: replay.status,
      changed: changed.status,
    };
  });

  test("another collector cannot read, seal or complete someone else's recording", async () => {
    const mine = await signIn(users.collector.email);
    const other = await signIn(users.collector2.email);
    const s = await prepared(mine, users.collector.id);
    const read = await call(`/api/v1/recordings/${s.recordingId}`, {
      jar: other,
    });
    assert.equal(read.status, 404, "absent and foreign are indistinguishable");
    const seal = await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      nativePost(other, s.seal),
    );
    assert.equal(seal.status, 404);
    await assert.rejects(
      recordSourceCompletion(
        deps,
        { userId: users.collector2.id },
        {
          recordingId: s.recordingId,
          fileId: s.seal.files[0].fileId,
          expectedTransportEpoch: 1,
          observedSizeBytes: s.seal.files[0].sizeBytes,
        },
      ),
      (e) => e.code === "not_found",
    );
    // The same client ID under another owner is an independent recording.
    const sameClientId = await call(
      "/api/v1/recordings",
      nativePost(other, createBody(s.clientRecordingId)),
    );
    assert.equal(sameClientId.status, 201);
    assert.notEqual(
      sameClientId.json.data.recording.recordingId,
      s.recordingId,
    );
    assert.equal(
      sameClientId.json.data.collectionPermissionRef,
      "sa19-e2e-c2.r1",
    );
  });

  test("seal first, then completions: one job only after every required file; replays are identical", async () => {
    const jar = await signIn(users.collector.email);
    const s = await prepared(jar, users.collector.id);
    const sealed = await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      browserPost(jar, s.seal),
    );
    assert.equal(sealed.status, 200, sealed.text);
    assert.equal(
      validateValue("http.recording.v1", sealed.json.data).valid,
      true,
    );
    assert.equal(sealed.json.data.status, "sealed");
    const reordered = await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      nativePost(jar, { files: [...s.seal.files].reverse() }),
    );
    assert.equal(reordered.status, 200, "order is not meaningful");
    const changed = await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      nativePost(jar, {
        files: s.seal.files.map((f, i) =>
          i ? f : { ...f, sizeBytes: String(Number(f.sizeBytes) + 1) },
        ),
      }),
    );
    assert.equal(changed.status, 409);
    assert.equal(changed.json.error.code, "idempotency_conflict");
    assert.equal(
      (await s.complete("source_mcap")).admission.state,
      "awaiting_uploads",
    );
    assert.equal(
      (await s.complete("recorder_metadata")).admission.state,
      "awaiting_uploads",
    );
    assert.equal((await jobsOf(s.recordingId)).length, 0);
    const last = await s.complete("source_manifest");
    assert.equal(last.admission.state, "admitted");
    const replay = await s.complete("source_manifest");
    assert.equal(replay.replayed, true);
    const sealReplay = await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      nativePost(jar, s.seal),
    );
    assert.equal(sealReplay.status, 200);
    const jobs = await jobsOf(s.recordingId);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].state, "queued");
    assert.equal(jobs[0].id, last.admission.jobId);
    const fetched = await call(`/api/v1/recordings/${s.recordingId}`, { jar });
    assert.equal(fetched.json.data.status, "uploaded");
    evidence.sealFirst = { recordingId: s.recordingId, jobs: jobs.length };
  });

  test("completions first, then the HTTP seal admits in the same transaction", async () => {
    const jar = await signIn(users.collector.email);
    const s = await prepared(jar, users.collector.id);
    for (const role of ["source_manifest", "source_mcap", "recorder_metadata"])
      assert.equal((await s.complete(role)).admission.state, "awaiting_seal");
    // Concurrent identical seals: one job.
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        call(
          `/api/v1/recordings/${s.recordingId}/seal`,
          nativePost(jar, s.seal),
        ),
      ),
    );
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200, 200, 200],
    );
    assert.ok(results.every((r) => r.json.data.status === "uploaded"));
    assert.equal((await jobsOf(s.recordingId)).length, 1);
    evidence.completionFirst = {
      recordingId: s.recordingId,
      concurrentSeals: 4,
      jobs: 1,
    };
  });

  test("binary source manifest admits through HTTP after same-length stored corruption is repaired", async () => {
    const jar = await signIn(users.collector.email);
    const s = await prepared(jar, users.collector.id, {
      encodeManifest: encodeSourceManifest,
    });
    const corrupt = Buffer.from(s.manifest);
    corrupt[corrupt.length - 1] ^= 1;
    await s.storeManifest(corrupt);
    for (const { role } of s.seal.files)
      assert.equal((await s.complete(role)).admission.state, "awaiting_seal");

    const sealPath = "/api/v1/recordings/" + s.recordingId + "/seal";
    const seal = () => call(sealPath, nativePost(jar, s.seal));
    const blocked = await seal();
    assert.equal(blocked.status, 200, blocked.text);
    assert.equal(blocked.json.data.status, "sealed");
    assert.deepEqual((await s.complete("source_manifest")).admission, {
      state: "manifest_unverified",
      code: "manifest_digest_mismatch",
    });
    assert.deepEqual(await admissionsOf(s.recordingId), []);
    assert.deepEqual(await jobsOf(s.recordingId), []);

    await s.storeManifest();
    const admitted = await seal();
    assert.equal(admitted.status, 200, admitted.text);
    assert.equal(admitted.json.data.status, "uploaded");
    assert.deepEqual(await admissionsOf(s.recordingId), [
      {
        outcome: "admitted",
        rejection_code: null,
        source_manifest_sha256: sha(s.manifest),
        permission_ref: s.collectionPermissionRef,
        clock_domains: ["unix"],
        counts: {
          video_frames: "30",
          dropped_video_frames: "0",
          motion_events: "200",
        },
      },
    ]);
    const jobs = await jobsOf(s.recordingId);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].state, "queued");
    assert.equal(jobs[0].source_manifest_sha256, sha(s.manifest));
    const replay = await seal();
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.json.data.status, "uploaded");
    assert.deepEqual(await jobsOf(s.recordingId), jobs);
  });

  test("binary source manifest with a different permission ref is rejected after its digest matches", async () => {
    const jar = await signIn(users.collector.email);
    const otherPermissionRef = await activeRef(users.collector2.id);
    assert.ok(otherPermissionRef);
    const s = await prepared(jar, users.collector.id, {
      encodeManifest: (declaration) =>
        encodeSourceManifest({
          ...declaration,
          collection_permission_ref: otherPermissionRef,
        }),
    });
    assert.notEqual(s.collectionPermissionRef, otherPermissionRef);
    assert.equal(
      s.collectionPermissionRef,
      await activeRef(users.collector.id),
    );
    for (const { role } of s.seal.files)
      assert.equal((await s.complete(role)).admission.state, "awaiting_seal");

    const response = await call(
      "/api/v1/recordings/" + s.recordingId + "/seal",
      nativePost(jar, s.seal),
    );
    assert.equal(response.status, 200, response.text);
    assert.equal(response.json.data.status, "failed");
    const admissions = await admissionsOf(s.recordingId);
    assert.equal(admissions.length, 1);
    assert.equal(admissions[0].outcome, "rejected");
    assert.equal(admissions[0].rejection_code, "permission_ref_mismatch");
    assert.equal(admissions[0].source_manifest_sha256, sha(s.manifest));
    assert.deepEqual(await jobsOf(s.recordingId), []);
  });

  test("an oversized stored manifest is refused by the bounded reader and never admits", async () => {
    const jar = await signIn(users.collector.email);
    const s = await prepared(jar, users.collector.id, { oversizeStored: true });
    await call(
      `/api/v1/recordings/${s.recordingId}/seal`,
      nativePost(jar, s.seal),
    );
    await s.complete("source_mcap");
    await s.complete("recorder_metadata");
    const out = await s.complete("source_manifest");
    assert.deepEqual(out.admission, {
      state: "manifest_unverified",
      code: "manifest_too_large",
    });
    assert.equal((await jobsOf(s.recordingId)).length, 0);
    const fetched = await call(`/api/v1/recordings/${s.recordingId}`, { jar });
    assert.equal(fetched.json.data.status, "sealed");
  });

  test("revoked permission blocks registration and admission; renewal is a new ref", async () => {
    const jar = await signIn(users.collector.email);
    const pending = await prepared(jar, users.collector.id);
    await call(
      `/api/v1/recordings/${pending.recordingId}/seal`,
      nativePost(jar, pending.seal),
    );
    await pending.complete("source_mcap");
    await pending.complete("recorder_metadata");
    const ref = await activeRef(users.collector.id);
    await revokeIngestPermission(owner, {
      permissionRef: ref,
      revokedBy: "operator@e2e",
      reason: "e2e",
    });
    const blocked = await call(
      "/api/v1/recordings",
      nativePost(jar, createBody()),
    );
    assert.equal(blocked.status, 403);
    const admission = await pending.complete("source_manifest");
    assert.equal(admission.admission.state, "blocked_permission");
    assert.equal((await jobsOf(pending.recordingId)).length, 0);
    await recordIngestPermission(owner, {
      permissionRef: "sa19-e2e-c1.r2",
      ownerUserId: users.collector.id,
      pilotScope: "sa19-e2e",
      coversCapture: true,
      coversProcessing: true,
      evidenceRef: "doc://pilot/sa19-e2e-renewal",
      recordedBy: "operator@e2e",
    });
    // The pending recording stays bound to its revoked approval.
    assert.equal(
      (
        await recordSourceCompletion(
          deps,
          { userId: users.collector.id },
          {
            recordingId: pending.recordingId,
            fileId: pending.seal.files.find((f) => f.role === "source_manifest")
              .fileId,
            expectedTransportEpoch: 1,
            observedSizeBytes: pending.seal.files.find(
              (f) => f.role === "source_manifest",
            ).sizeBytes,
          },
        )
      ).admission.state,
      "blocked_permission",
    );
    const renewed = await call(
      "/api/v1/recordings",
      nativePost(jar, createBody()),
    );
    assert.equal(renewed.status, 201);
    assert.equal(renewed.json.data.collectionPermissionRef, "sa19-e2e-c1.r2");
    evidence.permission = {
      revokedCreate: blocked.status,
      admission: admission.admission.state,
    };
  });

  test("role revocation applies to the next request on an existing session", async () => {
    const jar = await signIn(users.collector2.email);
    const ok = await call("/api/v1/recordings", nativePost(jar, createBody()));
    assert.equal(ok.status, 201);
    const id = ok.json.data.recording.recordingId;
    await owner.query(
      "UPDATE access SET enabled = false WHERE user_id = $1 AND role = 'collector'",
      [users.collector2.id],
    );
    const create = await call(
      "/api/v1/recordings",
      nativePost(jar, createBody()),
    );
    assert.equal(create.status, 403);
    const read = await call(`/api/v1/recordings/${id}`, { jar });
    assert.equal(read.status, 403);
    assert.ok(jar.cookies.get(SESSION), "the session itself is still valid");
    await owner.query(
      "UPDATE access SET enabled = true WHERE user_id = $1 AND role = 'collector'",
      [users.collector2.id],
    );
    assert.equal((await call(`/api/v1/recordings/${id}`, { jar })).status, 200);
    evidence.roleRevocation = { create: create.status, read: read.status };
  });

  test("route responses forward Better Auth's refreshed session cookie", async () => {
    const jar = await signIn(users.collector2.email);
    const token = decodeURIComponent(jar.cookies.get(SESSION)).split(".")[0];
    await owner.query(
      `UPDATE session SET "expiresAt" = now() + interval '5 days' WHERE token = $1`,
      [token],
    );
    const res = await call("/api/v1/recordings", nativePost(jar, createBody()));
    assert.equal(res.status, 201);
    const cookie = [res.headers["set-cookie"] ?? []]
      .flat()
      .find((c) => c.startsWith(`${SESSION}=`));
    assert.ok(cookie, "refreshed cookie forwarded on the recording route");
    const expiry = (
      await owner.query(`SELECT "expiresAt" FROM session WHERE token = $1`, [
        token,
      ])
    ).rows[0].expiresAt;
    assert.ok(expiry.getTime() > Date.now() + 6 * 86400e3, "row extended");
  });

  test("no configuration, credential or database detail leaks into responses", async () => {
    const jar = await signIn(users.collector.email);
    const bad = await call("/api/v1/recordings/not-a-uuid", { jar });
    assert.equal(bad.status, 404);
    for (const secret of [
      env.S3_SECRET_ACCESS_KEY,
      env.APP_DB_PASSWORD,
      env.BETTER_AUTH_SECRET,
    ])
      assert.ok(!bad.text.includes(secret));
    assert.doesNotMatch(logs, new RegExp(env.S3_SECRET_ACCESS_KEY));
  });
});

test("SA-150 recording holds, recipe and clip planning retry at 1280 and 390 CSS pixels", async () => {
  const collector = await signIn(users.collector.email);
  const staff = await signIn(users.staff.email);
  async function sealFixture(options) {
    const fixture = await prepared(collector, users.collector.id, options);
    const sealed = await call(
      "/api/v1/recordings/" + fixture.recordingId + "/seal",
      nativePost(collector, fixture.seal),
    );
    assert.equal(sealed.status, 200, sealed.text);
    await fixture.complete("source_mcap");
    await fixture.complete("recorder_metadata");
    const { admission } = await fixture.complete("source_manifest");
    return { id: fixture.recordingId, admission };
  }
  const unmatched = await sealFixture({ unmatched: true });
  assert.equal(unmatched.admission.reason, "needs_setup");
  assert.deepEqual(await jobsOf(unmatched.id), []);
  const automatic = await sealFixture({});
  assert.equal(automatic.admission.state, "admitted");
  const manual = await sealFixture({ manual: true });
  assert.equal(manual.admission.reason, "choose_recipe");
  assert.deepEqual(await jobsOf(manual.id), []);

  const binary = await findChrome();
  assert.ok(binary, "Chromium is required for recording operations");
  const chrome = await launchChrome(binary);
  const ev = async (expression) => {
    const { result, exceptionDetails } = await chrome.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    assert.equal(exceptionDetails, undefined, expression);
    return result.value;
  };
  async function waitFor(predicate, label) {
    const deadline = Date.now() + 15_000;
    while (!(await predicate())) {
      assert.ok(Date.now() < deadline, label);
      await sleep(75);
    }
  }
  const until = (expression) => waitFor(() => ev(expression), expression);
  const open = async (path, text) => {
    const { errorText, loaderId } = await chrome.send("Page.navigate", {
      url: origin + path,
    });
    assert.equal(errorText, undefined);
    assert.ok(loaderId, "Expected a new document for " + path);
    await waitFor(async () => {
      const { frameTree } = await chrome.send("Page.getFrameTree");
      return frameTree.frame.loaderId === loaderId;
    }, "Chrome did not commit " + path);
    await until(`decodeURIComponent(location.pathname + location.search) === ${JSON.stringify(decodeURIComponent(path))} &&
      document.querySelector("main")?.innerText.includes(${JSON.stringify(text)})`);
    assert.equal(
      await ev("document.documentElement.scrollWidth"),
      await ev("document.documentElement.clientWidth"),
    );
  };
  const click = async (name, scope = "main") => {
    const button = `[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(b => !b.disabled && b.checkVisibility() && b.textContent.trim() === ${JSON.stringify(name)})`;
    await until(`!!(${button})`);
    await ev(`(${button}).click()`);
  };
  const defaultRecipe = "egocentric_default@2";
  try {
    const { success } = await chrome.send("Network.setCookie", {
      name: SESSION,
      value: staff.cookies.get(SESSION),
      url: origin,
      httpOnly: true,
    });
    assert.ok(success);
    for (const width of [1280, 390]) {
      await chrome.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
      await open("/recordings?status=needs_setup", "Needs setup");
      await until(
        `!!document.querySelector('main a[href="/recordings/${unmatched.id}"]')`,
      );
      await open("/recordings/" + unmatched.id, "Copy device report");
      assert.equal(
        await ev(
          'document.querySelector("main").innerText.includes("Start processing")',
        ),
        false,
      );
      await open("/recipes?tab=devices", "StateAction mobile app");
      const recipeLink = `document.querySelector('main a[href="/recipes/${encodeURIComponent(defaultRecipe)}"]')`;
      await until(`!!(${recipeLink})`);
      assert.equal(
        await ev(`(${recipeLink}).textContent.trim()`),
        "egocentric_default",
      );
      const definitionPath = await ev(`(${recipeLink}).getAttribute("href")`);
      const definition = await call(definitionPath, {
        jar: staff,
        headers: { "sec-fetch-site": "same-origin" },
      });
      assert.equal(
        definition.status,
        200,
        "The default recipe definition must load",
      );
      await open(definitionPath, "egocentric_default · v2");
      await until(
        `!!document.querySelector('main a[href="/recordings/${automatic.id}"]')`,
      );
      await open("/recordings/" + manual.id, "Choose a recipe");
      await click("Choose a recipe");
      await until(
        `document.querySelector('dialog[open] select')?.value === "${defaultRecipe}"`,
      );
      if (width === 1280) await click("Close", "dialog[open]");
    }
    await click("Start processing", "dialog[open]");
    await waitFor(
      async () => (await jobsOf(manual.id)).length === 1,
      "recipe selection queued planning",
    );
    const [job] = await jobsOf(manual.id);

    // Walk the fixture through the guarded state machine and record termination.
    const { fixtureRunJob, fixtureReapJob } = await dist("jobs/fixtures.js");
    await fixtureRunJob(owner, job.id);
    await owner.query(
      "UPDATE jobs SET state = 'failed', error_code = 'dispatch_lost', finished_at = now() WHERE id = $1",
      [job.id],
    );
    await fixtureReapJob(owner, job.id);
    const diagnostic = await call("/recordings/" + manual.id, {
      jar: staff,
      headers: {
        "sec-fetch-site": "same-origin",
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
      },
    });
    assert.equal(diagnostic.status, 200, "the failed recording still renders");
    assert.ok(
      diagnostic.text.includes("Retry failed steps"),
      "the failed recording exposes a retry",
    );
    for (const width of [1280, 390]) {
      await chrome.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: width < 600,
      });
      await open("/recordings/" + manual.id, "Retry failed steps");
      assert.match(
        await ev('document.querySelector("main").innerText'),
        /Clip planning[\s\S]*Failed/,
      );
      await click("Retry failed steps");
      await until(
        `document.querySelector('dialog[open]')?.innerText.includes("same sealed source")`,
      );
      if (width === 1280) await click("Close", "dialog[open]");
    }
    await click("Start retry", "dialog[open]");
    await waitFor(
      async () => (await jobsOf(manual.id)).length === 2,
      "retry creates one successor",
    );
    const successor = (await jobsOf(manual.id)).find(({ id }) => id !== job.id);
    assert.equal(successor.state, "queued");
    assert.equal(successor.source_manifest_sha256, job.source_manifest_sha256);
    assert.equal(
      (
        await owner.query("SELECT previous_job_id FROM jobs WHERE id = $1", [
          successor.id,
        ])
      ).rows[0].previous_job_id,
      job.id,
    );
  } finally {
    await chrome.close();
  }
});
