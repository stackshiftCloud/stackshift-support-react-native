import assert from "node:assert/strict";
import { test } from "node:test";
import { ConversationStore } from "../src/conversation-store";
import type {
  SupportEventConnector,
  SupportEventHandlers,
  SupportEventRequest,
} from "../src/event-connector";
import { client, conversation, json, message } from "./fixture";

type Connection = {
  request: SupportEventRequest;
  handlers: SupportEventHandlers;
  closed: boolean;
};
const timing = { baseMs: 20, capMs: 40, fallbackMs: 60, random: () => 1 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const event = (id: string, record: object) =>
  `id: ${id}\nevent: x\ndata: ${JSON.stringify(record)}\n\n`;
const created = (conversationId = "a") =>
  event("c2", {
    resource_type: "message",
    event_type: "message.created",
    payload: { conversation_id: conversationId },
  });

function harness() {
  const connections: Connection[] = [];
  const requests: string[] = [];
  let refreshes = 0;
  const connector: SupportEventConnector = (request, handlers) => {
    const connection = { request, handlers, closed: false };
    connections.push(connection);
    return {
      close() {
        connection.closed = true;
      },
    };
  };
  const sdk = client(
    async (url) => {
      if (url.pathname.endsWith("/refresh")) {
        refreshes++;
        return json({ access_token: "rotated", refresh_token: "rotated" });
      }
      requests.push(`${url.pathname.replace("/support/native/v1", "")}${url.search}`);
      if (url.pathname.endsWith("/case")) return json({}, 404);
      return json(
        url.pathname.endsWith("/messages")
          ? { items: url.searchParams.has("after_sequence") ? [message(2)] : [message(1)] }
          : conversation(),
      );
    },
    30000,
    { eventConnector: connector, realtimeTiming: timing },
  );
  const store = new ConversationStore(sdk, "a");
  return {
    sdk,
    store,
    connections,
    requests,
    refreshes: () => refreshes,
    last: () => connections.at(-1)!,
    async open() {
      store.start();
      await sleep(5);
      connections.at(-1)!.handlers.open(200);
      connections.at(-1)!.handlers.chunk("id: c1\nevent: ready\ndata: {}\n\n");
      requests.length = 0;
    },
    done() {
      store.dispose();
      sdk.destroy();
    },
  };
}

test("message event fetches only newer messages for that room and no polling while connected", async () => {
  const h = harness();
  const other: string[] = [];
  const detach = h.sdk.realtime.attach({
    event: (action) => other.push(action.kind),
    poll: () => other.push("poll"),
  });
  await h.open();
  h.last().handlers.chunk(created("elsewhere"));
  h.last().handlers.chunk(created());
  await sleep(5);
  assert.deepEqual(h.requests, ["/conversations/a/messages?after_sequence=1"]);
  assert.deepEqual(
    h.store.messages.map((value) => value.sequence),
    [1, 2],
  );
  assert.deepEqual(other, ["messages", "messages"]);
  h.last().handlers.chunk(
    event("c3", {
      resource_type: "case",
      event_type: "case.updated",
      payload: { conversation_id: "a" },
    }),
  );
  await sleep(5);
  assert.deepEqual(h.requests.slice(1), ["/conversations/a/case"]);
  h.requests.length = 0;
  await sleep(timing.fallbackMs * 3);
  assert.deepEqual(h.requests, []);
  assert.equal(h.sdk.realtime.cursor, "c3");
  detach();
  h.done();
});

test("disconnect starts fallback polling, reconnect resumes the cursor and stops it", async () => {
  const h = harness();
  await h.open();
  h.last().handlers.chunk(created());
  await sleep(5);
  h.requests.length = 0;
  h.last().handlers.close();
  await sleep(timing.fallbackMs + 10);
  assert.ok(h.requests.includes("/conversations/a"));
  assert.equal(h.connections.length, 2);
  assert.equal(h.last().request.headers["Last-Event-ID"], "c2");
  h.last().handlers.open(200);
  h.requests.length = 0;
  await sleep(timing.fallbackMs * 3);
  assert.deepEqual(h.requests, []);
  h.last().handlers.chunk("event: reconnect\ndata: {}\n\n");
  assert.equal(h.connections.length, 3);
  assert.equal(h.connections[1].closed, true);
  assert.equal(h.last().request.headers["Last-Event-ID"], "c2");
  h.done();
});

test("resync drops the cursor, reloads the room and fires the tickets hook", async () => {
  const h = harness();
  let tickets = 0;
  const unsubscribe = h.sdk.onTicketsChanged(() => tickets++);
  await h.open();
  h.last().handlers.chunk(
    event("t1", { resource_type: "ticket", resource_id: "t" }),
  );
  h.last().handlers.chunk(
    'event: resync_required\ndata: {"code":"resync_required"}\n\n',
  );
  await sleep(5);
  assert.equal(tickets, 2);
  assert.equal(h.sdk.ticketsRevision, 2);
  assert.equal(h.sdk.realtime.cursor, undefined);
  assert.equal(h.last().request.headers["Last-Event-ID"], undefined);
  assert.ok(h.requests.includes("/conversations/a/messages"));
  unsubscribe();
  h.done();
});

test("401 on connect refreshes exactly once before backing off", async () => {
  const h = harness();
  h.store.start();
  await sleep(5);
  h.last().handlers.open(401);
  await sleep(5);
  assert.equal(h.refreshes(), 1);
  assert.equal(h.last().request.headers.Authorization, "Bearer rotated");
  const count = h.connections.length;
  h.last().handlers.open(401);
  await sleep(2);
  assert.equal(h.refreshes(), 1);
  assert.equal(h.connections.length, count);
  await sleep(timing.capMs + 5);
  assert.equal(h.connections.length, count + 1);
  h.done();
});

test("stream runs only while the view is foregrounded and the cursor survives", async () => {
  const h = harness();
  await h.open();
  h.store.setForeground(false);
  assert.equal(h.last().closed, true);
  await sleep(timing.fallbackMs * 2);
  assert.equal(h.connections.length, 1);
  h.store.setForeground(true);
  assert.equal(h.connections.length, 2);
  assert.equal(h.last().request.headers["Last-Event-ID"], "c1");
  h.store.dispose();
  assert.equal(h.last().closed, true);
  h.sdk.restore({ access_token: "next", refresh_token: "next" });
  const store = new ConversationStore(h.sdk, "a");
  store.start();
  assert.equal(h.last().request.headers["Last-Event-ID"], undefined);
  assert.equal(h.last().request.headers.Authorization, "Bearer next");
  store.dispose();
  h.sdk.destroy();
});
