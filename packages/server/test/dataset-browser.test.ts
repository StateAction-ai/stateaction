import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DATASET_BROWSER_MEDIA_TYPE as MEDIA,
  decodeDatasetBrowserView,
  decodeDatasetCreated,
  decodeDatasetPicker,
  decodeDatasetRenamed,
  encodeDatasetCreate,
  encodeDatasetRename,
} from "@stateaction/contracts/dataset-browser";
import {
  decodeCaptionHistory,
  decodeReviewSegmentMarks,
} from "@stateaction/contracts/review-commands";
import type { AuthRuntime } from "../src/auth/runtime.js";
import { datasetRoutes, reviewClipRoutes } from "../src/datasets/http.js";
import { datasetAuthenticator } from "../src/datasets/next.js";
import { reviewBrowseRoutes } from "../src/datasets/review-browse-next.js";

const ORIGIN = "http://localhost:4000";
const ID = "00000000-0000-4000-8000-000000000009";
const CLIP_ID = "00000000-0000-4000-8000-000000000010";
const SHA = "a".repeat(64);
const AT = "2026-01-01T00:00:00Z";
const PICKER = {
  matches: [
    {
      datasetId: ID,
      name: "Kitchen",
      revision: 1,
      member: false,
      shared: true,
    },
  ],
  saved: [
    {
      datasetId: ID,
      name: "Kitchen",
      revision: 1,
      member: false,
      shared: true,
    },
  ],
  exactMatch: false,
};

function fixture() {
  let saved: { name: unknown; revision: number } | undefined;
  let pickerCalls = 0;
  const sql = {
    async query(query: string | { text: string }, params: unknown[] = []) {
      const text = typeof query === "string" ? query : query.text;
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(text)) return { rows: [] };
      if (text.startsWith("SELECT catalog_has_role"))
        return {
          rows: [{ ok: params[0] === "staff" && params[1] === "staff" }],
        };
      if (text.startsWith('insert into "datasets"')) {
        assert.equal(params[0], ID);
        if (saved) return { rowCount: 0, rows: [] };
        saved = { name: params[1], revision: 1 };
        return { rowCount: 1, rows: [] };
      }
      if (text.startsWith('select "revision" from "datasets"')) {
        const matches =
          saved && (text.endsWith("for update") || saved.name === params[2]);
        return { rows: matches ? [[saved!.revision]] : [] };
      }
      if (text.startsWith('update "datasets"')) {
        assert.ok(saved);
        saved = { name: params[0], revision: saved.revision + 1 };
        return { rowCount: 1, rows: [] };
      }
      if (text.startsWith("SELECT d.id, d.name")) {
        return {
          rows: saved
            ? [
                {
                  id: ID,
                  name: saved.name,
                  revision: saved.revision,
                  clip_count: "0",
                  duration_ns: "0",
                  contains_imported: null,
                  is_staff: params[0] === "staff",
                  created_at: "2026-01-01T00:00:00Z",
                },
              ]
            : [],
        };
      }
      if (text.includes("FROM caption_corrections c")) {
        assert.deepEqual(params, [CLIP_ID, ID, SHA, 2, ID, "staff", 3]);
        return {
          rows: [
            {
              id: ID,
              segment_id: ID,
              revision: 2,
              mark_revision: 0,
              text: null,
              not_needed: true,
              undo_revision: null,
              reviewer_name: "Reviewer",
              at: AT,
            },
          ],
        };
      }
      if (text.startsWith("SELECT j.id AS job_id")) {
        assert.deepEqual(params, [CLIP_ID, ID]);
        return {
          rows: [
            {
              job_id: ID,
              segment_count: 2,
              sha: SHA,
              file_id: ID,
            },
          ],
        };
      }
      if (text.startsWith("WITH RECURSIVE ancestors AS")) {
        assert.deepEqual(params, [ID, SHA, true]);
        return {
          rows: [
            {
              job_id: CLIP_ID,
              segment_id: ID,
              revision: 3,
              verdict: "issue",
              issue_type: "caption",
              note: null,
              created_at: AT,
            },
          ],
        };
      }
      if (text.startsWith("WITH binding AS")) {
        pickerCalls += 1;
        assert.deepEqual(params, ["staff", CLIP_ID, "Kitchen", [ID]]);
        return { rows: [PICKER] };
      }
      assert.fail("Unexpected dataset query");
    },
    async connect() {
      return this;
    },
    release() {},
  };
  const get = () =>
    ({
      ready: async () => undefined,
      pool: sql,
      guard: {
        trustedOrigins: [ORIGIN],
        async sessions(headers: Headers) {
          const userId = headers.get("x-test-principal");
          return {
            setCookies: [],
            session: userId
              ? {
                  sessionId: "test-session",
                  userId,
                  email: "test@example.invalid",
                  name: "Fixture",
                  expiresAt: new Date("2099-01-01"),
                }
              : null,
          };
        },
        access: {
          async grantsFor(userId: string) {
            return [
              {
                role: userId === "staff" ? "staff" : "customer",
                enabled: true,
              },
            ];
          },
        },
      },
    }) as unknown as AuthRuntime;
  const deps = {
    pool: get().pool,
    authenticate: datasetAuthenticator(get),
    signer: {
      async presignRead() {
        assert.fail("Unexpected media grant");
      },
    },
  };
  return {
    routes: datasetRoutes(deps),
    clips: reviewClipRoutes({
      ...deps,
      reader: {
        async read() {
          assert.fail("Unexpected object read");
        },
      },
    }),
    picker: reviewBrowseRoutes(get).picker,
    pickerCalls: () => pickerCalls,
  };
}

const make = (path: string, init: RequestInit = {}, user = "staff") => {
  const headers = new Headers(init.headers);
  if (user) headers.set("x-test-principal", user);
  return new Request(ORIGIN + path, { ...init, headers });
};
const raw = async (response: Response) =>
  new Uint8Array(await response.arrayBuffer());
const binary = {
  accept: MEDIA,
  "content-type": MEDIA,
  "x-stateaction-client": "web",
};
const json = {
  "content-type": "application/json",
  "x-stateaction-client": "web",
};
const PATH = "/api/v1/datasets";
const DETAIL = PATH + "/" + ID;

test("dataset create, view and rename share the existing JSON and revision semantics", async () => {
  const { routes } = fixture();
  const input = { datasetId: ID, name: " Kitchen " };
  const created = await routes.createDataset(
    make(PATH, {
      method: "POST",
      body: encodeDatasetCreate(input),
      headers: binary,
    }),
  );
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("content-type"), MEDIA);
  assert.match(created.headers.get("cache-control")!, /private, no-store/);
  assert.equal(created.headers.get("vary"), "Cookie, Authorization, Accept");
  assert.deepEqual(decodeDatasetCreated(await raw(created)), {
    datasetId: ID,
    revision: 1,
  });

  const replay = await routes.createDataset(
    make(PATH, {
      method: "POST",
      body: JSON.stringify(input),
      headers: json,
    }),
  );
  assert.equal(replay.status, 200);
  assert.deepEqual((await replay.json()).data, { datasetId: ID, revision: 1 });

  const renamed = await routes.renameDataset(
    make(DETAIL, {
      method: "PATCH",
      body: encodeDatasetRename({ name: "Studio", expectedRevision: 1 }),
      headers: binary,
    }),
    ID,
  );
  assert.equal(renamed.status, 200);
  assert.deepEqual(decodeDatasetRenamed(await raw(renamed)), { revision: 2 });

  for (const role of ["staff", "customer"]) {
    const modern = await routes.getDataset(
      make(DETAIL, { headers: { accept: MEDIA } }, role),
      ID,
    );
    const old = await routes.getDataset(
      make(DETAIL, { headers: { accept: MEDIA + ";q=0" } }, role),
      ID,
    );
    const dto = decodeDatasetBrowserView(await raw(modern));
    assert.deepEqual(dto, (await old.json()).data);
    assert.equal(dto.name, "Studio");
    assert.equal(dto.revision, role === "staff" ? 2 : undefined);
    assert.equal(dto.createdAt === undefined, role !== "staff");
  }

  const stale = await routes.renameDataset(
    make(DETAIL, {
      method: "PATCH",
      body: encodeDatasetRename({ name: "Stale", expectedRevision: 1 }),
      headers: binary,
    }),
    ID,
  );
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, "conflict");
});

test("dataset binary writes keep origin, client header, staff, body and revision checks", async () => {
  const { routes } = fixture();
  const body = encodeDatasetCreate({ datasetId: ID, name: "Kitchen" });
  for (const [headers, user] of [
    [{ "content-type": MEDIA }, "staff"],
    [{ ...binary, origin: "http://example.invalid" }, "staff"],
    [{ ...binary, "sec-fetch-site": "cross-site" }, "staff"],
    [binary, "customer"],
  ] as const) {
    const denied = await routes.createDataset(
      make(PATH, { method: "POST", body, headers }, user),
    );
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).error.code, "forbidden");
  }
  const malformed = await routes.createDataset(
    make(PATH, {
      method: "POST",
      body: Uint8Array.of(255),
      headers: binary,
    }),
  );
  assert.equal(malformed.status, 422);
  const oversized = await routes.createDataset(
    make(PATH, {
      method: "POST",
      body: new Uint8Array(65537),
      headers: binary,
    }),
  );
  assert.equal(oversized.status, 413);
  const emptyRevision = await routes.renameDataset(
    make(DETAIL, {
      method: "PATCH",
      body: encodeDatasetRename({ name: "Studio", expectedRevision: 0 }),
      headers: binary,
    }),
    ID,
  );
  assert.equal(emptyRevision.status, 422);
});

test("picker preserves search and saved facts and keeps private errors as JSON", async () => {
  const { picker, pickerCalls } = fixture();
  const path =
    "/api/v2/review-clips/" + CLIP_ID + "/dataset-picker?q=Kitchen&id=" + ID;
  const modern = await picker(
    make(path, { headers: { accept: MEDIA } }),
    CLIP_ID,
  );
  assert.equal(modern.status, 200);
  assert.equal(modern.headers.get("content-type"), MEDIA);
  assert.deepEqual(decodeDatasetPicker(await raw(modern)), PICKER);
  const legacy = await picker(make(path), CLIP_ID);
  assert.deepEqual((await legacy.json()).data, PICKER);
  const customer = await picker(
    make(path, { headers: { accept: MEDIA } }, "customer"),
    CLIP_ID,
  );
  assert.equal(customer.status, 404);
  assert.equal((await customer.json()).error.code, "not_found");
  const badQuery = await picker(
    make(path + "&q=Other", { headers: { accept: MEDIA } }),
    CLIP_ID,
  );
  assert.equal(badQuery.status, 422);
  assert.equal((await badQuery.json()).error.code, "invalid_request");
  assert.equal(pickerCalls(), 2);
});

test("caption history and segment marks preserve result pins and explicit nulls", async () => {
  const { clips, routes } = fixture();
  const captionPath =
    "/api/v2/review-clips/" +
    CLIP_ID +
    "/segments/" +
    ID +
    "/caption?job=" +
    ID +
    "&manifest=" +
    SHA +
    "&selection=2&before=3";
  const accept = { headers: { accept: MEDIA } };
  const modern = await clips.caption(make(captionPath, accept), CLIP_ID, ID);
  const historical = await clips.caption(make(captionPath), CLIP_ID, ID);
  assert.equal(modern.status, 200);
  assert.equal(modern.headers.get("content-type"), MEDIA);
  const history = decodeCaptionHistory(await raw(modern));
  assert.deepEqual(history, (await historical.json()).data);
  assert.deepEqual(
    history.map(({ text, undoRevision, notNeeded, markRevision }) => [
      text,
      undoRevision,
      notNeeded,
      markRevision,
    ]),
    [[null, null, true, 0]],
  );
  const denied = await clips.caption(
    make(captionPath, accept, "customer"),
    CLIP_ID,
    ID,
  );
  assert.equal(denied.status, 404);
  assert.equal((await denied.json()).error.code, "not_found");

  const marksPath =
    "/api/v1/recordings/" + CLIP_ID + "/segment-marks?run=" + ID + "&version=2";
  const modernMarks = await routes.getSegmentMarks(
    make(marksPath, accept),
    CLIP_ID,
  );
  const historicalMarks = await routes.getSegmentMarks(
    make(marksPath),
    CLIP_ID,
  );
  assert.equal(modernMarks.status, 200);
  const marks = decodeReviewSegmentMarks(await raw(modernMarks));
  assert.deepEqual(marks, (await historicalMarks.json()).data);
  assert.deepEqual(
    marks.marks.map(({ revision, originJobId, originRevision }) => [
      revision,
      originJobId,
      originRevision,
    ]),
    [[0, CLIP_ID, 3]],
  );
});
