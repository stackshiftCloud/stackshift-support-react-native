import assert from "node:assert/strict";
import { test } from "node:test";
import { CaseStore } from "../src/case-store";
import { caseCopy } from "../src/case-copy";
import { client, deferred, json } from "./fixture";
const fixture = (id = "a") => ({
  case: {
    id: "case",
    conversation_id: id,
    state: "waiting_for_approval",
    engineering_status: "waiting_deployment",
    revision: 2,
    questions: [],
    deadline_at: "2099-01-01T00:00:00Z",
  },
  confirmations: [
    {
      receipt_id: "receipt",
      revision: 7,
      operation: "repair",
      arguments: { enabled: true, count: 3 },
      expires_at: "2099-01-01T00:00:00Z",
    },
  ],
});
test("exact receipt revision and bodyless confirmation, stale requires reload", async () => {
  const posts: RequestInit[] = [];
  const sdk = client(async (url, options) => {
    if (options.method === "POST") {
      assert.ok(
        url.pathname.endsWith("/conversations/a/case/confirmations/receipt"),
      );
      posts.push(options);
      return json({ error: { code: "stale_revision" } }, 409);
    }
    return json(fixture());
  });
  const store = new CaseStore(
    sdk,
    () => "a",
    () => {},
  );
  await store.refresh();
  const receipt = store.value!.confirmations[0];
  await store.confirm(receipt);
  await store.confirm(receipt);
  assert.equal(posts.length, 1);
  assert.equal(store.error, true);
  assert.equal(new Headers(posts[0].headers).get("If-Match"), "7");
  assert.equal(posts[0].body, undefined);
  store.dispose();
  sdk.destroy();
});
test("foreign projection rejected; replaced ID and disposed load cannot publish", async () => {
  const foreign = client(async () => json(fixture("other")));
  await assert.rejects(foreign.caseStatus("a"));
  foreign.destroy();
  const pending = deferred<Response>();
  const sdk = client(async () => pending.promise);
  let id = "a";
  const store = new CaseStore(
    sdk,
    () => id,
    () => {},
  );
  const work = store.refresh();
  id = "b";
  store.dispose();
  pending.resolve(json(fixture()));
  await work;
  assert.equal(store.value, undefined);
  sdk.destroy();
});
test("session replacement cannot publish old case and all languages distinguish confirmation from success", async () => {
  const pending = deferred<Response>();
  const sdk = client(async () => pending.promise);
  const store = new CaseStore(
    sdk,
    () => "a",
    () => {},
  );
  const work = store.refresh();
  sdk.restore({ access_token: "other", refresh_token: "other" });
  store.reset();
  pending.resolve(json(fixture()));
  await work;
  assert.equal(store.value, undefined);
  for (const language of ["en", "fr", "pcm"]) {
    assert.notEqual(
      caseCopy(language).text("confirmed"),
      caseCopy(language).state("completed"),
    );
    assert.ok(caseCopy(language).text("confirm").length > 5);
  }
  store.dispose();
  sdk.destroy();
});

test("engineering progress uses localized states", () => {
 for (const lang of ["en", "fr", "pcm"]) assert.notEqual(caseCopy(lang).engineering("waiting_deployment"), caseCopy(lang).state("active"));
});
