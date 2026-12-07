import assert from "node:assert/strict";
import { test } from "node:test";
import { fromBinary } from "@bufbuild/protobuf";
import { MeSchema } from "@stateaction/contracts";
import type { AccessGrant } from "../src/auth/access.js";
import { meRoute, type AuthRuntime } from "../src/auth/runtime.js";

const id = "opaque:user_1";
const expiresAt = new Date("2030-01-01T00:00:00Z");
const url = "https://example.test/api/v1/me";
const cookies = ["session=rotated; Path=/; HttpOnly", "old=; Max-Age=0"];

test("me negotiates protobuf with the same identity, access and refresh cookies", async () => {
  for (const { grants, status, roles } of [
    {
      grants: [
        { role: "customer", enabled: true },
        { role: "collector", enabled: true },
      ],
      status: "active",
      roles: ["collector", "customer"],
    },
    { grants: [], status: "pending", roles: [] },
    {
      grants: [{ role: "collector", enabled: false }],
      status: "disabled",
      roles: [],
    },
  ] satisfies { grants: AccessGrant[]; status: string; roles: string[] }[]) {
    const runtime = {
      ready: async () => {},
      guard: {
        trustedOrigins: ["https://example.test"],
        sessions: async (headers, options) => {
          assert.equal(headers.get("cookie"), "session=test");
          assert.equal(options?.refresh, true);
          return {
            session: {
              sessionId: "private-row",
              userId: id,
              email: "test@example.test",
              name: "",
              expiresAt,
            },
            setCookies: cookies,
          };
        },
        access: {
          grantsFor: async (userId) => {
            assert.equal(userId, id);
            return grants;
          },
        },
      },
    } satisfies Pick<AuthRuntime, "ready" | "guard">;
    const route = meRoute(() => runtime as AuthRuntime);
    const legacy = await route(
      new Request(url, { headers: { cookie: "session=test" } }),
    );
    const binary = await route(
      new Request(url, {
        headers: { cookie: "session=test", accept: "application/x-protobuf" },
      }),
    );
    assert.equal(legacy.headers.get("content-type"), "application/json");
    assert.equal(binary.headers.get("content-type"), "application/x-protobuf");
    for (const res of [legacy, binary]) {
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
      assert.match(res.headers.get("vary") ?? "", /\bAccept\b/);
      assert.deepEqual(res.headers.getSetCookie(), cookies);
    }
    const { data } = await legacy.json();
    const me = fromBinary(MeSchema, new Uint8Array(await binary.arrayBuffer()));
    assert.match(me.requestId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(
      {
        user: { id: me.user?.id, email: me.user?.email, name: me.user?.name },
        access: { status: me.access?.status, roles: me.access?.roles },
        session: { expiresAt: me.session?.expiresAt },
      },
      data,
    );
    assert.deepEqual(data.access, { status, roles });
    assert.equal(data.user.name, "");
  }
});

test("me still returns a safe JSON problem and clears cookies on failed auth", async () => {
  const runtime = {
    ready: async () => {},
    guard: {
      trustedOrigins: [],
      sessions: async () => ({ session: null, setCookies: [cookies[1]!] }),
      access: { grantsFor: async () => [] },
    },
  } satisfies Pick<AuthRuntime, "ready" | "guard">;
  const res = await meRoute(() => runtime as AuthRuntime)(
    new Request(url, { headers: { accept: "application/x-protobuf" } }),
  );
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("content-type"), "application/json");
  assert.deepEqual(res.headers.getSetCookie(), [cookies[1]]);
  assert.equal((await res.json()).error.code, "unauthenticated");
});
