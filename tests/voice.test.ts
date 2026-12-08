import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { client, json } from "./fixture";

mock.module("@react-native-documents/picker", {
  namedExports: {
    errorCodes: { OPERATION_CANCELED: "cancelled" },
    isErrorWithCode: () => false,
    pick: async () => [],
    keepLocalCopy: async () => [],
    saveDocuments: async () => [],
  },
});
mock.module("react-native-file-access", {
  namedExports: {
    Dirs: { CacheDir: "/cache" },
    FileSystem: {
      stat: async () => ({ size: 2048 }),
      hash: async () => "b".repeat(64),
      mkdir: async () => {},
      writeFile: async () => {},
      unlink: async () => {},
    },
  },
});
const uploads: { method?: string; url?: string; body?: unknown }[] = [];
class FakeXHR {
  upload = {};
  status = 200;
  timeout = 0;
  withCredentials = true;
  onload?: () => void;
  method?: string;
  url?: string;
  body?: unknown;
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader() {}
  send(body: unknown) {
    this.body = body;
    uploads.push(this);
    queueMicrotask(() => this.onload?.());
  }
  abort() {}
}
Object.assign(globalThis, { XMLHttpRequest: FakeXHR });
const { uploadVoiceNote } = await import("../src/files");
const { waveformBars, voiceClock, isVoiceNote } = await import("../src/voice");

test("voice notes reserve on the audio route, upload the bytes, complete and wait until ready", async () => {
  const calls: string[] = [];
  let polls = 0;
  const sdk = client(async (url, options) => {
    calls.push(`${options.method} ${url.pathname}`);
    if (url.pathname.endsWith("/audio")) {
      assert.deepEqual(JSON.parse(String(options.body)), {
        filename: "voice-1.m4a",
        content_type: "audio/mp4",
        byte_size: 2048,
        sha256: "b".repeat(64),
        source_channel: "react_native",
      });
      return json({
        id: "note",
        upload: { url: "https://objects.example.test/note", method: "PUT", headers: {} },
      });
    }
    if (url.pathname.endsWith("/complete")) return json({});
    polls++;
    return json({
      id: "note",
      filename: "voice-1.m4a",
      state: polls < 2 ? "scanning" : "ready",
      byte_size: 2048,
      declared_content_type: "audio/mp4",
    });
  });
  const file = await uploadVoiceNote(sdk, "/cache/StackshiftSupport/voice-1.m4a", new AbortController().signal, {
    interval: 1,
  });
  assert.equal(file.state, "ready");
  assert.deepEqual(uploads[0].body, { uri: "file:///cache/StackshiftSupport/voice-1.m4a" });
  assert.equal(uploads[0].method, "PUT");
  assert.deepEqual(calls, [
    "POST /support/native/v1/audio",
    "POST /support/native/v1/audio/note/complete",
    "GET /support/native/v1/attachments/note/status",
    "GET /support/native/v1/attachments/note/status",
  ]);
  sdk.destroy();
});

test("a rejected voice note stops polling with an error", async () => {
  const sdk = client(async (url) => {
    if (url.pathname.endsWith("/audio"))
      return json({ id: "note", upload: { url: "https://objects.example.test/note", method: "PUT", headers: {} } });
    if (url.pathname.endsWith("/complete")) return json({});
    return json({ id: "note", filename: "n.m4a", state: "rejected", byte_size: 1, declared_content_type: "audio/mp4" });
  });
  await assert.rejects(
    uploadVoiceNote(sdk, "/cache/n.m4a", new AbortController().signal, { interval: 1 }),
    /attachment_not_ready/,
  );
  sdk.destroy();
});

test("waveform bars are RMS per bucket scaled to 4 through 22", () => {
  const samples = new Float32Array(44);
  for (let index = 0; index < 44; index++) samples[index] = index < 2 ? 1 : index < 4 ? 0.5 : 0;
  const bars = waveformBars([samples]);
  assert.equal(bars.length, 22);
  assert.equal(bars[0], 22);
  assert.equal(bars[1], 13);
  assert.ok(bars.slice(2).every((height) => height === 4));
  assert.deepEqual(waveformBars([new Float32Array(10)]), Array(22).fill(4));
});

test("voice clock and audio detection", () => {
  assert.equal(voiceClock(0), "0:00");
  assert.equal(voiceClock(74.9), "1:14");
  assert.equal(voiceClock(300), "5:00");
  const base = { id: "a", filename: "a", state: "ready", byte_size: 1 };
  assert.ok(isVoiceNote({ ...base, declared_content_type: "audio/mp4" }));
  assert.ok(!isVoiceNote({ ...base, declared_content_type: "image/png" }));
});
