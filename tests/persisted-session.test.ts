import assert from "node:assert/strict";
import { test } from "node:test";
import { StackshiftSupportClient } from "../src/client";
import { SupportMemorySessionStorage } from "../src/session-storage";
import { parseInstant } from "../src/session-vault";
import { json } from "./fixture";

const key = "stackshift.support.session:https://api.example.test:pk";
const future = "2999-01-01T00:00:00.123456789Z";
const issued = (token: string) => ({
  session_id: `session-${token}`,
  access_token: token,
  refresh_token: `${token}-refresh`,
  access_expires_at: "2999-01-01T00:00:00Z",
  refresh_expires_at: "2999-01-01T00:00:00Z",
  absolute_expires_at: future,
});
const assertion = (sub: string) =>
  `h.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.s`;
type Handler = (url: URL, options: RequestInit) => Promise<Response>;
function sdk(storage: SupportMemorySessionStorage, handler: Handler) {
  return new StackshiftSupportClient(
    "https://api.example.test",
    "pk",
    (async (url, options) => handler(new URL(String(url)), options!)) as typeof fetch,
    30000,
    { sessionStorage: storage },
  );
}
const stored = (storage: SupportMemorySessionStorage) => {
  const value = storage.read(key);
  return value ? JSON.parse(value) : undefined;
};

test("anonymous sessions persist and restore without network", async () => {
  const storage = new SupportMemorySessionStorage();
  let calls = 0;
  const first = sdk(storage, async () => (calls++, json(issued("a1"))));
  await first.startAnonymous();
  const { refresh_expires_at: _, ...persisted } = issued("a1");
  assert.deepEqual(stored(storage), { ...persisted, identified: false });
  const second = sdk(storage, async () => (calls++, json(issued("a2"))));
  const restored = await second.startAnonymous();
  assert.equal(calls, 1);
  assert.equal(restored.access_token, "a1");
  assert.equal(second.currentSession?.refresh_token, "a1-refresh");
  const third = sdk(storage, async () => json({}));
  assert.equal((await third.restoreStoredSession())?.access_token, "a1");
});

test("expired or undecodable stored sessions are ignored and deleted", async () => {
  const storage = new SupportMemorySessionStorage();
  storage.write(
    key,
    JSON.stringify({ ...issued("old"), absolute_expires_at: "2000-01-01T00:00:00Z" }),
  );
  assert.equal(await sdk(storage, async () => json({})).restoreStoredSession(), undefined);
  assert.equal(storage.read(key), undefined);
  storage.write(key, "{broken");
  let calls = 0;
  await sdk(storage, async () => (calls++, json(issued("new")))).startAnonymous();
  assert.equal(calls, 1);
  assert.equal(stored(storage).access_token, "new");
  assert.equal(parseInstant(future), Date.parse("2999-01-01T00:00:00.123Z"));
});

test("rotation is stored before use and concurrent refreshes share one request", async () => {
  const storage = new SupportMemorySessionStorage();
  let refreshes = 0;
  const client = sdk(storage, async (url, options) => {
    if (url.pathname.endsWith("/anonymous")) return json(issued("a1"));
    if (url.pathname.endsWith("/refresh")) {
      refreshes++;
      assert.equal(JSON.parse(String(options.body)).refresh_token, "a1-refresh");
      return json(issued("rotated"));
    }
    const bearer = new Headers(options.headers).get("Authorization");
    if (bearer !== "Bearer rotated") return json({}, 401);
    assert.equal(stored(storage).refresh_token, "rotated-refresh");
    return json({ items: [] });
  });
  await client.startAnonymous();
  await Promise.all([client.conversations(), client.conversations()]);
  assert.equal(refreshes, 1);
  assert.equal(stored(storage).identified, false);
});

test("rejected refresh, logout and destroy clear stored tokens", async () => {
  const storage = new SupportMemorySessionStorage();
  const client = sdk(storage, async (url) =>
    url.pathname.endsWith("/anonymous") ? json(issued("a1")) : json({}, 401),
  );
  await client.startAnonymous();
  await assert.rejects(client.conversations());
  assert.equal(client.isAuthenticated, false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(storage.read(key), undefined);
  await client.startAnonymous();
  assert.ok(storage.read(key));
  await client.logout().catch(() => undefined);
  assert.equal(storage.read(key), undefined);
  await client.startAnonymous();
  client.destroy();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(storage.read(key), undefined);
});

test("identify reuses a stored session only for the same subject", async () => {
  const storage = new SupportMemorySessionStorage();
  let created = 0;
  const client = sdk(storage, async () => json(issued(`i${++created}`)));
  await client.identify(assertion("user-1"));
  assert.deepEqual(
    [stored(storage).identified, stored(storage).subject],
    [true, "user-1"],
  );
  assert.equal((await client.identify(assertion("user-1"))).access_token, "i1");
  assert.equal(created, 1);
  assert.equal((await client.identify(assertion("user-2"))).access_token, "i2");
  assert.equal(stored(storage).subject, "user-2");
  assert.equal((await client.startAnonymous()).access_token, "i3");
  await client.identify("not-a-jwt");
  assert.equal(created, 4);
  assert.equal((await client.identify("not-a-jwt")).access_token, "i5");
});

test("host-managed restore is not persisted and storage failures never break start", async () => {
  const storage = new SupportMemorySessionStorage();
  storage.write(key, JSON.stringify(issued("saved")));
  const client = sdk(storage, async () => json(issued("rotated")));
  client.restore({ access_token: "host", refresh_token: "host-refresh" });
  await client.refresh();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(storage.read(key), undefined);
  const broken = new StackshiftSupportClient(
    "https://api.example.test",
    "pk",
    (async () => json(issued("a1"))) as typeof fetch,
    30000,
    {
      sessionStorage: {
        read: () => Promise.reject(new Error("locked")),
        write: () => {
          throw new Error("full");
        },
        delete: () => Promise.reject(new Error("locked")),
      },
    },
  );
  assert.equal((await broken.startAnonymous()).access_token, "a1");
  assert.equal((await broken.refresh()).access_token, "a1");
});
