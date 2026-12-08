import assert from "node:assert/strict";
import { test } from "node:test";
import { ConversationStore } from "../src/conversation-store";
import { client, conversation, deferred, json, message } from "./fixture";

test("retry freezes body/key/attachments and preserves newer draft", async () => {
  const writes: RequestInit[] = [];
  const sdk = client(async (url, options) => {
    if (options.method === "POST") {
      writes.push(options);
      return writes.length === 1 ? json({}, 503) : json(message(1, "Original"));
    }
    return json(
      url.pathname.endsWith("/messages") ? { items: [] } : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  store.setBody("Original");
  await store.send();
  store.setBody("Newer draft");
  await store.send();
  assert.equal(writes[0].body, writes[1].body);
  assert.deepEqual(writes[0].headers, writes[1].headers);
  assert.equal(store.draft.body, "Newer draft");
  assert.equal(store.draft.intent, undefined);
  assert.equal(store.messages[0].body, "Original");
  store.dispose();
  sdk.destroy();
});
test("validation rejection permits changed payload under a fresh key", async () => {
  const writes: RequestInit[] = [];
  const sdk = client(async (url, options) => {
    if (options.method === "POST") {
      writes.push(options);
      return json({}, 422);
    }
    return json(
      url.pathname.endsWith("/messages") ? { items: [] } : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  store.setBody("First");
  await store.send();
  store.setBody("Edited");
  await store.send();
  assert.notEqual(
    new Headers(writes[0].headers).get("Idempotency-Key"),
    new Headers(writes[1].headers).get("Idempotency-Key"),
  );
  assert.equal(JSON.parse(String(writes[1].body)).body, "Edited");
  store.dispose();
  sdk.destroy();
});
test("concurrent sends cannot duplicate or clear newer typing", async () => {
  const pending = deferred<Response>();
  let writes = 0;
  const sdk = client(async (url, options) => {
    if (options.method === "POST") {
      writes++;
      return pending.promise;
    }
    return json(
      url.pathname.endsWith("/messages") ? { items: [] } : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  store.setBody("First");
  const sending = store.send();
  await store.send();
  store.setBody("Newer");
  pending.resolve(json(message()));
  await sending;
  assert.equal(writes, 1);
  assert.equal(store.draft.body, "Newer");
  store.dispose();
  sdk.destroy();
});
test("retains older pages and catches multiple missed pages without duplicates", async () => {
  let latest = 2;
  const sdk = client(async (url) => {
    if (!url.pathname.endsWith("/messages")) return json(conversation());
    const before = Number(url.searchParams.get("before_sequence"));
    if (before > 1)
      return json({
        items: [message(before - 1)],
        previous_sequence: before > 2 ? before - 1 : undefined,
      });
    return json({ items: [message(latest)], previous_sequence: latest });
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  await store.older();
  latest = 4;
  await store.refresh();
  assert.deepEqual(
    store.messages.map((item) => item.sequence),
    [1, 2, 3, 4],
  );
  assert.equal(store.previous, undefined);
  store.dispose();
  sdk.destroy();
});
test("visible read is foreground-only and failures do not create retry loops", async () => {
  let reads = 0;
  const sdk = client(async (url, options) => {
    if (options.method === "PUT") {
      reads++;
      return json({}, 503);
    }
    return json(
      url.pathname.endsWith("/messages")
        ? { items: [message()] }
        : conversation(),
    );
  });
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  store.foreground = false;
  await store.markVisibleRead();
  assert.equal(reads, 0);
  store.foreground = true;
  store.visibleTail = false;
  await store.markVisibleRead();
  assert.equal(reads, 0);
  store.setVisibleTail(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.markVisibleRead();
  await store.markVisibleRead();
  assert.equal(reads, 1);
  assert.ok(store.readError);
  store.dispose();
  sdk.destroy();
});
test("resolved state permits reopening; new conversation requires ready attachments", async () => {
  let payload: { attachment_ids: string[] } | undefined;
  const sdk = client(async (url, options) => {
    if (options.method === "POST") {
      payload = JSON.parse(String(options.body));
      return json({
        conversation: conversation("created"),
        message: message(),
      });
    }
    return json(
      url.pathname.endsWith("/messages")
        ? { items: [] }
        : conversation("a", "resolved"),
    );
  });
  const old = new ConversationStore(sdk, "a");
  await old.refresh();
  assert.equal(old.canSend, true);
  const fresh = new ConversationStore(sdk);
  fresh.addAttachment({
    id: "file",
    filename: "receipt.pdf",
    state: "scanning",
    byte_size: 2,
    declared_content_type: "application/pdf",
  });
  await fresh.send();
  assert.equal(payload, undefined);
  fresh.addAttachment({ ...fresh.draft.attachments[0], state: "ready" });
  assert.equal(await fresh.send(), "created");
  assert.deepEqual(
    (payload as { attachment_ids: string[] } | undefined)?.attachment_ids,
    ["file"],
  );
  assert.equal(sdk.drafts.has("new"), false);
  assert.equal(fresh.draft.attachments.length, 0);
  old.dispose();
  fresh.dispose();
  sdk.destroy();
});
test("destroy during send cannot restore a private draft", async () => {
  const pending = deferred<Response>();
  const sdk = client(async (url, options) =>
    options.method === "POST"
      ? pending.promise
      : json(
          url.pathname.endsWith("/messages") ? { items: [] } : conversation(),
        ),
  );
  const store = new ConversationStore(sdk, "a");
  await store.refresh();
  store.setBody("private");
  const operation = store.send();
  sdk.destroy();
  pending.resolve(json(message()));
  await operation;
  assert.equal(sdk.drafts.size, 0);
  store.dispose();
});
