import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { SupportCallMediaEngine as LaneAEngine } from "../../src/call-media.ts";

type Message = Record<string, unknown>;
const invoked: [string, unknown[]][] = [];
let emitterListener: ((message: Message) => void) | undefined;
let failStart = false;

const nativeModule = new Proxy(
  {},
  {
    get: (_, name: string) =>
      async (...args: unknown[]) => {
        invoked.push([name, args]);
        if (name === "start" && failStart) throw new Error("start_failed");
        if (name === "start") return { sessionId: "s1", callId: "c1", participantId: "p1" };
        if (name === "inputDevices") return [{ id: "1", label: "Built-in" }];
        if (name === "audioRoutes") return ["receiver", "speaker", "car", "bluetooth"];
        return null;
      },
  },
);

mock.module("react-native", {
  namedExports: {
    NativeModules: { StackshiftSupportCalls: nativeModule },
    NativeEventEmitter: class {
      addListener(_: string, listener: (message: Message) => void) {
        emitterListener = listener;
        return { remove() {} };
      }
    },
  },
});

const { CallMedia, StackshiftSupportCalls, SupportCalls, handleNativeMessage, parseMediaEvent, toSupportEvent } = await import(
  "../src/index.ts"
);

test("parses native media events", () => {
  assert.deepEqual(parseMediaEvent({ type: "connection", value: "reconnecting" }), {
    type: "connection",
    state: "reconnecting",
  });
  assert.deepEqual(parseMediaEvent({ type: "micPermission", value: "denied" }), {
    type: "micPermission",
    permission: "denied",
  });
  assert.deepEqual(parseMediaEvent({ type: "levels", value: { p1: 0.5, p2: "x" } }), {
    type: "levels",
    levels: { p1: 0.5 },
  });
  assert.deepEqual(parseMediaEvent({ type: "inputLevel", value: 0.2 }), { type: "inputLevel", level: 0.2 });
  assert.deepEqual(parseMediaEvent({ type: "shareEnded" }), { type: "shareEnded" });
  assert.equal(parseMediaEvent({ type: "connection", value: "weird" }), null);
  assert.equal(parseMediaEvent({ type: "nope" }), null);
  assert.deepEqual(parseMediaEvent({ type: "audioRoute", value: { current: "speaker", available: ["receiver", "speaker", "car"] } }), {
    type: "audioRoute",
    current: "speaker",
    available: ["receiver", "speaker"],
  });
  assert.deepEqual(
    parseMediaEvent({
      type: "reconnecting",
      value: { deadline_at: "2026-12-06T10:00:20.000Z", reason: "network_changed", network: "satellite" },
    }),
    { type: "reconnecting", deadline_at: "2026-12-06T10:00:20.000Z", reason: "network_changed", network: "unknown" },
  );
});

test("configure answers native token requests", async () => {
  await SupportCalls.configure("https://api.example", async (force) => (force ? "fresh" : "cached"));
  assert.equal(invoked.at(-1)?.[0], "configure");
  assert.ok(emitterListener);
  emitterListener({ kind: "accessToken", requestId: "r1", forceRefresh: true });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(invoked.at(-1), ["provideAccessToken", ["r1", "fresh"]]);
  let opened = "";
  SupportCalls.onOpenCall = (id) => (opened = id);
  handleNativeMessage({ kind: "openCall", callId: "c9" });
  assert.equal(opened, "c9");
});

test("sessions receive buffered and live events and call through to native", async () => {
  const join = { provider: "cloudflare", payload: { call_id: "c1", participant_id: "p1" } };
  handleNativeMessage({ kind: "media", sessionId: "s1", type: "micPermission", value: "granted" });
  const session = await CallMedia.start(join, { inputDeviceId: "1" });
  assert.deepEqual(invoked.at(-1), [
    "start",
    [join, { inputDeviceId: "1", callId: null, api: null, listenOnly: false }],
  ]);
  const seen: unknown[] = [];
  const stop = session.events((event) => seen.push(event));
  handleNativeMessage({ kind: "media", sessionId: "s1", type: "connection", value: "connected" });
  handleNativeMessage({ kind: "media", sessionId: "other", type: "connection", value: "failed" });
  assert.deepEqual(seen, [
    { type: "micPermission", permission: "granted" },
    { type: "connection", state: "connected" },
  ]);
  stop();
  handleNativeMessage({ kind: "media", sessionId: "s1", type: "shareEnded" });
  assert.equal(seen.length, 2);
  await session.setMuted(true);
  assert.deepEqual(invoked.at(-1), ["setMuted", ["s1", true]]);
  assert.deepEqual(await session.inputDevices(), [{ id: "1", label: "Built-in" }]);
  await session.leave();
  assert.deepEqual(invoked.at(-1), ["leave", ["s1"]]);
});

test("engine conforms to the SDK interface", () => {
  const engine: LaneAEngine = StackshiftSupportCalls.engine();
  assert.ok(engine);
  assert.deepEqual(toSupportEvent({ type: "audioRoute", current: "speaker", available: ["speaker"] }), {
    type: "audioRoute",
    current: "speaker",
    available: ["speaker"],
  });
});

async function adaptedSession() {
  return StackshiftSupportCalls.engine().start(
    { provider: "cloudflare", expires_at: "2026-12-06T10:00:00Z", payload: { participant_id: "p1" } },
    { callId: "c1", api: { baseUrl: "https://api.example/support/native/v1", headers: { Authorization: "Bearer t" } } },
  );
}

test("adapter forwards audio route and reconnecting events to SDK listeners", async () => {
  const session = await adaptedSession();
  const seen: unknown[] = [];
  const stop = session.subscribe((event) => seen.push(event));
  handleNativeMessage({
    kind: "media",
    sessionId: "s1",
    type: "audioRoute",
    value: { current: "receiver", available: ["receiver", "speaker", "bluetooth"] },
  });
  handleNativeMessage({
    kind: "media",
    sessionId: "s1",
    type: "reconnecting",
    value: { deadline_at: "2026-12-06T10:00:20.000Z", reason: "network_changed", network: "cellular" },
  });
  assert.deepEqual(seen, [
    { type: "audioRoute", current: "receiver", available: ["receiver", "speaker", "bluetooth"] },
    { type: "reconnecting", deadline_at: "2026-12-06T10:00:20.000Z", reason: "network_changed", network: "cellular" },
  ]);
  stop();
  await session.leave();
});

test("initial audio route sent during start reaches a late SDK listener", async () => {
  handleNativeMessage({
    kind: "media",
    sessionId: "s1",
    type: "audioRoute",
    value: { current: "receiver", available: ["receiver", "speaker"] },
  });
  const session = await adaptedSession();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const seen: unknown[] = [];
  const stop = session.subscribe((event) => seen.push(event));
  assert.deepEqual(seen, [{ type: "audioRoute", current: "receiver", available: ["receiver", "speaker"] }]);
  stop();
  await session.leave();
});

test("adapter lists and sets audio routes through the native session", async () => {
  const session = await adaptedSession();
  assert.deepEqual(await session.audioRoutes(), ["receiver", "speaker", "bluetooth"]);
  assert.deepEqual(invoked.at(-1), ["audioRoutes", ["s1"]]);
  await session.setAudioRoute("speaker");
  assert.deepEqual(invoked.at(-1), ["setAudioRoute", ["s1", "speaker"]]);
  await session.leave();
});

test("engine adapts sessions to the support interface", async () => {
  const session = await StackshiftSupportCalls.engine().start(
    { provider: "cloudflare", expires_at: "2026-12-06T10:00:00Z", payload: { participant_id: "p1" } },
    { callId: "c1", api: { baseUrl: "https://api.example/support/native/v1", headers: { Authorization: "Bearer t" } } },
  );
  const start = invoked.filter(([name]) => name === "start").at(-1)?.[1][1] as Record<string, unknown>;
  assert.equal(start.callId, "c1");
  assert.deepEqual(start.api, {
    baseUrl: "https://api.example/support/native/v1",
    headers: { Authorization: "Bearer t" },
    headersKey: null,
  });
  assert.deepEqual(session.inputDevices(), [{ id: "1", label: "Built-in" }]);
  const seen: unknown[] = [];
  const stop = session.subscribe((event) => seen.push(event));
  handleNativeMessage({ kind: "media", sessionId: "s1", type: "micPermission", value: "granted" });
  assert.deepEqual(seen, [{ type: "micPermission", state: "granted" }]);
  stop();
  await session.syncTracks();
  assert.deepEqual(invoked.at(-1), ["syncTracks", ["s1"]]);
  await session.leave();
});

test("header providers are asked per request and released on leave and failed start", async () => {
  let issued = 0;
  const join = { provider: "cloudflare", payload: { participant_id: "p1" } };
  const session = await CallMedia.start(join, {
    callId: "c1",
    api: { baseUrl: "https://api.example/support/native/v1", headers: async () => ({ Authorization: `Bearer t${++issued}` }) },
  });
  const options = invoked.filter(([name]) => name === "start").at(-1)?.[1][1] as { api: { headers: unknown; headersKey: string } };
  assert.deepEqual(options.api.headers, {});
  const key = options.api.headersKey;
  assert.ok(key);
  handleNativeMessage({ kind: "mediaHeaders", requestId: "q1", key });
  handleNativeMessage({ kind: "mediaHeaders", requestId: "q2", key });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const replies = invoked.filter(([name]) => name === "provideMediaHeaders").map(([, args]) => args);
  assert.deepEqual(replies.slice(-2), [
    ["q1", { Authorization: "Bearer t1" }],
    ["q2", { Authorization: "Bearer t2" }],
  ]);
  await session.leave();
  handleNativeMessage({ kind: "mediaHeaders", requestId: "q3", key });
  assert.deepEqual(invoked.at(-1), ["provideMediaHeaders", ["q3", null]]);

  await CallMedia.start(join, { callId: "c2", api: { baseUrl: "https://api.example", headers: { Authorization: "Bearer s" } } });
  const plain = invoked.filter(([name]) => name === "start").at(-1)?.[1][1] as { api: { headers: unknown; headersKey: unknown } };
  assert.deepEqual(plain.api, { baseUrl: "https://api.example", headers: { Authorization: "Bearer s" }, headersKey: null });

  failStart = true;
  await assert.rejects(CallMedia.start(join, { callId: "c3", api: { baseUrl: "https://api.example", headers: () => ({}) } }));
  failStart = false;
  const failed = invoked.filter(([name]) => name === "start").at(-1)?.[1][1] as { api: { headersKey: string } };
  handleNativeMessage({ kind: "mediaHeaders", requestId: "q4", key: failed.api.headersKey });
  assert.deepEqual(invoked.at(-1), ["provideMediaHeaders", ["q4", null]]);
});
