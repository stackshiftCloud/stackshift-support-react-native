import assert from "node:assert/strict";
import { test } from "node:test";
import {
  StackshiftSupportClient,
  SupportRequestError,
  SupportSessionChanged,
  emptyDraft,
} from "../src/client";
import { client, deferred, json } from "./fixture";

test("late refresh cannot overwrite a restored identity or expose old response", async () => {
  const pending = deferred<Response>(),
    entered = deferred<void>();
  const sdk = client(async (url, options) => {
    if (url.pathname.endsWith("/refresh")) {
      entered.resolve();
      return pending.promise;
    }
    return new Headers(options.headers).get("Authorization") === "Bearer new"
      ? json({ items: [] })
      : json({}, 401);
  });
  const request = sdk.conversations();
  const check = assert.rejects(request, SupportSessionChanged);
  await entered.promise;
  sdk.restore({ access_token: "new", refresh_token: "new-refresh" });
  pending.resolve(json({ access_token: "old", refresh_token: "old-refresh" }));
  await check;
  assert.deepEqual(await sdk.conversations(), []);
  assert.equal(sdk.currentSession?.access_token, "new");
  sdk.destroy();
});
test("logout completion cannot erase a newer identity", async () => {
  const pending = deferred<Response>();
  const sdk = client(async () => pending.promise);
  const logout = sdk.logout(),
    check = assert.rejects(logout, SupportSessionChanged);
  sdk.restore({ access_token: "new", refresh_token: "new-refresh" });
  pending.resolve(json({}));
  await check;
  assert.equal(sdk.isAuthenticated, true);
  sdk.destroy();
});
test("concurrent 401s share one committed refresh and expose rotation", async () => {
  let refreshes = 0;
  const observed: string[] = [];
  const sdk = client(async (url, options) => {
    if (url.pathname.endsWith("/refresh")) {
      refreshes++;
      return json({
        access_token: "rotated",
        refresh_token: "rotated-refresh",
      });
    }
    return new Headers(options.headers).get("Authorization") ===
      "Bearer rotated"
      ? json({ items: [] })
      : json({}, 401);
  });
  sdk.subscribe(() => {
    if (sdk.currentSession) observed.push(sdk.currentSession.refresh_token);
  });
  await Promise.all([sdk.conversations(), sdk.conversations()]);
  assert.equal(refreshes, 1);
  assert.ok(observed.includes("rotated-refresh"));
  sdk.destroy();
});
test("later identity start wins and no old bearer reaches anonymous endpoints", async () => {
  const old = deferred<Response>();
  const sdk = client(async (url, options) => {
    assert.equal(new Headers(options.headers).has("Authorization"), false);
    return url.pathname.endsWith("/anonymous")
      ? old.promise
      : json({ access_token: "new", refresh_token: "new-refresh" });
  });
  const first = sdk.startAnonymous(),
    check = assert.rejects(first, SupportSessionChanged);
  await sdk.identify("assertion");
  old.resolve(json({ access_token: "stale", refresh_token: "stale" }));
  await check;
  assert.equal(sdk.currentSession?.access_token, "new");
  sdk.destroy();
});
test("destroy and refresh expiry clear private drafts", async () => {
  const sdk = client(async () => json({}, 401));
  sdk.drafts.set("a", { ...emptyDraft(), body: "private" });
  await assert.rejects(sdk.conversations(), SupportRequestError);
  assert.equal(sdk.isAuthenticated, false);
  assert.equal(sdk.drafts.size, 0);
});
test("timeout includes response headers and response body", async () => {
  const sdk = client(async () => new Promise<Response>(() => {}), 10);
  await assert.rejects(sdk.conversations(), /timed out/);
  sdk.destroy();
  const body = client(
    async () =>
      ({ ok: true, text: () => new Promise<string>(() => {}) }) as Response,
    10,
  );
  await assert.rejects(body.conversations(), /timed out/);
  body.destroy();
});
test("rejects credential-bearing and remote HTTP origins; safely parses deep links", () => {
  assert.throws(() => new StackshiftSupportClient("http://example.test", "pk"));
  assert.throws(
    () => new StackshiftSupportClient("https://u:p@example.test", "pk"),
  );
  const sdk = client(async () => json({}));
  assert.equal(sdk.conversationId("invalid url"), undefined);
  assert.equal(
    sdk.conversationId("stackshift-support://conversation/a/extra"),
    undefined,
  );
  const id = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
  assert.equal(sdk.handleDeepLink(`stackshift-support://conversation/${id}`), true);
  assert.equal(sdk.navigationIntent?.id, id);
  sdk.destroy();
  assert.equal(sdk.navigationIntent, undefined);
});
test("second unauthorized response expires the session without endless retry", async () => {
  let calls = 0;
  const sdk = client(async (url) => {
    calls++;
    return url.pathname.endsWith("refresh")
      ? json({ access_token: "new", refresh_token: "new" })
      : json({}, 401);
  });
  await assert.rejects(sdk.conversations(), SupportRequestError);
  assert.equal(calls, 3);
  assert.equal(sdk.isAuthenticated, false);
});
