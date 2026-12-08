import assert from "node:assert/strict";
import { test } from "node:test";
import { ConversationStore } from "../src/conversation-store";
import { emptyDraft } from "../src/models";
import { client, conversation, deferred, json, message } from "./fixture";

test("logout clears identity and drafts before revocation and never refreshes", async () => {
  const pending = deferred<Response>();
  let bearer: string | null = null;
  const sdk = client(async (url, options) => {
    assert.ok(url.pathname.endsWith("/logout"));
    bearer = new Headers(options.headers).get("Authorization");
    return pending.promise;
  });
  sdk.drafts.set("a", { ...emptyDraft(), body: "private" });
  const logout = sdk.logout();
  assert.equal(sdk.isAuthenticated, false);
  assert.equal(sdk.drafts.size, 0);
  assert.equal(bearer, "Bearer access");
  pending.resolve(json({}, 401));
  await assert.rejects(logout);
  assert.equal(sdk.isAuthenticated, false);
});

test("refresh revalidates retained older message redactions", async () => {
  let redacted = false;
  const sdk = client(async (url) => {
    if (!url.pathname.endsWith("/messages")) return json(conversation());
    if (url.searchParams.has("before_sequence"))
      return json({
        items: [
          {
            ...message(1, "sensitive old message"),
            ...(redacted
              ? { body: undefined, redacted_at: "2026-10-09T12:00:00Z" }
              : {}),
          },
        ],
      });
    return json({ items: [message(2)], previous_sequence: 2 });
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  await store.older();
  redacted = true;
  await store.refresh();
  assert.equal(store.messages[0].body, undefined);
  assert.ok(store.messages[0].redacted_at);
  assert.deepEqual(
    store.messages.map((value) => value.sequence),
    [1, 2],
  );
  store.dispose();
  sdk.destroy();
});

test("conversation refresh bridges new pages before preserving the older cursor", async () => {
  const cursors: (string | null)[] = [];
  const sdk = client(async (url) => {
    const cursor = url.searchParams.get("cursor");
    cursors.push(cursor);
    return json(
      cursor === null
        ? {
            items: [conversation("newest")],
            next_cursor: "middle",
            total_unread_count: 4,
          }
        : cursor === "middle"
          ? {
              items: [conversation("missed")],
              next_cursor: "known",
              total_unread_count: 4,
            }
          : {
              items: [conversation("old")],
              next_cursor: "older",
              total_unread_count: 4,
            },
    );
  });
  const page = await sdk.retainedConversations("old");
  assert.deepEqual(
    page.items.map((value) => value.id),
    ["newest", "missed", "old"],
  );
  assert.equal(page.next_cursor, "older");
  assert.deepEqual(cursors, [null, "middle", "known"]);
  sdk.destroy();
});

test("read acknowledgements require the current latest item to become viewable", async () => {
  let latest = 1;
  const reads: number[] = [];
  const sdk = client(async (url, options) => {
    if (options.method === "PUT") {
      reads.push(JSON.parse(String(options.body)).sequence);
      return json({});
    }
    return json(
      url.pathname.endsWith("/messages")
        ? { items: Array.from({ length: latest }, (_, i) => message(i + 1)) }
        : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  await store.markVisibleRead();
  assert.deepEqual(reads, []);
  store.setVisibleTail(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(reads, [1]);
  latest = 2;
  await store.refresh();
  await store.markVisibleRead();
  assert.deepEqual(reads, [1]);
  store.setVisibleTail(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(reads, [1, 2]);
  store.dispose();
  sdk.destroy();
});

test("covered mounted conversation pauses polling until host focus resumes", async () => {
  let calls = 0;
  const sdk = client(async (url) => {
    calls++;
    return json(
      url.pathname.endsWith("/messages") ? { items: [] } : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  store.foreground = false;
  store.start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 0);
  store.setForeground(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 3);
  store.dispose();
  sdk.destroy();
});
