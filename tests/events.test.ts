import assert from "node:assert/strict";
import { test } from "node:test";
import { classifySupportEvent, SupportEventParser } from "../src/events";

test("parser joins chunks split mid-line, multi-line data, comments and CRLF", () => {
  const parser = new SupportEventParser();
  assert.deepEqual(parser.feed(": heartbeat\n\nid: c1\nev"), []);
  assert.deepEqual(parser.feed("ent: ready\ndata: {}\n"), []);
  assert.deepEqual(parser.feed("\n"), [{ id: "c1", event: "ready", data: "{}" }]);
  assert.deepEqual(
    parser.feed("id:c2\r\nevent: x\r\ndata: one\r\ndata:  two\r"),
    [],
  );
  assert.deepEqual(parser.feed("\n\r\n"), [
    { id: "c2", event: "x", data: "one\n two" },
  ]);
  assert.deepEqual(parser.feed("\n\n: only comment\n\n"), []);
});

const frame = (record: object, event = "x", id = "c") => ({
  id,
  event,
  data: JSON.stringify(record),
});

test("classifier maps control frames and resource events", () => {
  for (const event of ["ready", "watermark"])
    assert.deepEqual(classifySupportEvent({ id: "c", event, data: "{}" }), {
      kind: "cursor",
    });
  assert.equal(
    classifySupportEvent({ event: "reconnect", data: "{}" }).kind,
    "reconnect",
  );
  assert.equal(
    classifySupportEvent({
      event: "resync_required",
      data: '{"code":"resync_required"}',
    }).kind,
    "resync",
  );
  assert.equal(
    classifySupportEvent({ event: "access_revoked", data: "{}" }).kind,
    "revoked",
  );
  assert.deepEqual(
    classifySupportEvent(
      frame({
        resource_type: "message",
        event_type: "message.created",
        payload: { conversation_id: "a" },
      }),
    ),
    { kind: "messages", conversationId: "a", redacted: false },
  );
  assert.deepEqual(
    classifySupportEvent(
      frame({
        resource_type: "message",
        event_type: "message.redacted",
        payload: { conversation_id: "a" },
      }),
    ),
    { kind: "messages", conversationId: "a", redacted: true },
  );
  assert.deepEqual(
    classifySupportEvent(
      frame({ resource_type: "conversation", resource_id: "a", payload: {} }),
    ),
    { kind: "conversation", conversationId: "a" },
  );
  assert.deepEqual(
    classifySupportEvent(
      frame({
        resource_type: "case",
        event_type: "case.updated",
        resource_id: "case",
        payload: { conversation_id: "a" },
      }),
    ),
    { kind: "case", conversationId: "a" },
  );
  for (const record of [
    { resource_type: "ticket", resource_id: "t" },
    { resource_type: "ticket_update", payload: { ticket_id: "t" } },
    { resource_type: "other", event_type: "ticket.updated" },
  ])
    assert.equal(classifySupportEvent(frame(record)).kind, "tickets");
  assert.equal(
    classifySupportEvent(frame({ resource_type: "message", payload: {} })).kind,
    "ignored",
  );
  assert.equal(
    classifySupportEvent({ id: "c", event: "x", data: "not json" }).kind,
    "ignored",
  );
});
