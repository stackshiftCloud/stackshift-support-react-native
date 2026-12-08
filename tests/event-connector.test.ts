import assert from "node:assert/strict";
import { test } from "node:test";
import { xhrEventConnector } from "../src/event-connector";

class FakeXHR {
  static last?: FakeXHR;
  readyState = 0;
  status = 0;
  responseText = "";
  withCredentials = true;
  headers: Record<string, string> = {};
  aborted = false;
  onreadystatechange?: () => void;
  onprogress?: () => void;
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  constructor() {
    FakeXHR.last = this;
  }
  open() {
    this.readyState = 1;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send() {}
  abort() {
    this.aborted = true;
  }
  receive(text: string) {
    this.readyState = 3;
    this.status = 200;
    this.responseText += text;
    this.onreadystatechange?.();
    this.onprogress?.();
  }
}

test("XHR connector streams only the new part of the growing response", () => {
  const original = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest;
  const seen: string[] = [];
  try {
    const connection = xhrEventConnector(
      { url: "https://api.example.test/events", headers: { "Last-Event-ID": "c" } },
      {
        open: (status) => seen.push(`open:${status}`),
        chunk: (text) => seen.push(text),
        close: () => seen.push("close"),
      },
    );
    const xhr = FakeXHR.last!;
    assert.equal(xhr.withCredentials, false);
    assert.equal(xhr.headers["Last-Event-ID"], "c");
    xhr.receive("id: 1\n");
    xhr.receive("event: ready\n\n");
    xhr.readyState = 4;
    xhr.onload?.();
    assert.deepEqual(seen, ["open:200", "id: 1\n", "event: ready\n\n", "close"]);
    connection.close();
    assert.equal(xhr.aborted, false);
  } finally {
    globalThis.XMLHttpRequest = original;
  }
});
