import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeBootstrap } from "../src/branding";
import type {
  SupportAudioRoute,
  SupportCallMediaEngine,
  SupportCallMediaEvent,
  SupportCallMediaOptions,
  SupportCallMediaSession,
} from "../src/call-media";
import { SupportCallController } from "../src/call-controller";
import { callWait, supportCallCopy, supportCallTextKeys, supportCallTextShape } from "../src/call-copy";
import type { SupportEventConnector, SupportEventHandlers } from "../src/event-connector";
import { classifySupportEvent } from "../src/events";
import { client, json } from "./fixture";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const call = (state = "connecting", extra: object = {}) => ({
  id: "c1",
  conversation_id: "a",
  state,
  answered_by: "ai",
  participants: [{ id: "p-ai", kind: "ai", display_name: "Assistant", avatar_url: null }],
  started_at: "2026-12-06T10:00:00Z",
  connected_at: null,
  ended_at: null,
  ended_reason: null,
  duration_seconds: 0,
  recording: { active: false, retention_days: 0 },
  screen_share: { allowed: false, active: false },
  ring: null,
  reconnect: null,
  callback_offered: false,
  summary: { status: "none", bullets: [] },
  transcript_available: false,
  ...extra,
});
const availability = (extra: object = {}) => ({
  enabled: true,
  state: "open",
  answered_by: "ai",
  hours_label: null,
  open_until_label: "Calls open until 6 pm WAT",
  retry_after_seconds: null,
  recording: { enabled: false, retention_days: 0 },
  screen_share_allowed: false,
  video_allowed: false,
  callback: { asap: true, slots: true },
  ring_seconds: 45,
  ...extra,
});
const media = { provider: "cloudflare", expires_at: "2026-12-06T11:00:00Z", payload: { token: "m" } };

function fakeEngine() {
  const listeners = new Set<(event: SupportCallMediaEvent) => void>();
  const state = {
    left: 0,
    syncs: 0,
    muted: false,
    route: "receiver" as SupportAudioRoute,
    started: [] as SupportCallMediaOptions[],
  };
  const session: SupportCallMediaSession = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setMuted(value) {
      state.muted = value;
    },
    setInputDevice() {},
    inputDevices: () => [{ id: "d1", label: "iPhone microphone" }],
    audioRoutes: async () => ["receiver", "speaker"],
    setAudioRoute: async (route) => {
      state.route = route;
    },
    startScreenShare: async () => undefined,
    stopScreenShare() {},
    syncTracks: async () => {
      state.syncs++;
    },
    leave: async () => {
      state.left++;
    },
  };
  const engine: SupportCallMediaEngine = {
    start: async (_join, options) => {
      state.started.push(options);
      return session;
    },
  };
  return { engine, state, emit: (event: SupportCallMediaEvent) => listeners.forEach((listener) => listener(event)) };
}

type Route = (body: Record<string, unknown>, headers: Record<string, string>) => Response;
function harness(routes: Record<string, Route>, enabled = true) {
  const requests: { route: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const streams: { url: string; handlers: SupportEventHandlers; closed: boolean }[] = [];
  const connector: SupportEventConnector = (request, handlers) => {
    const stream = { url: request.url, handlers, closed: false };
    streams.push(stream);
    return {
      close() {
        stream.closed = true;
      },
    };
  };
  const sdk = client(
    async (url, options) => {
      const route = `${options.method} ${url.pathname.replace("/support/native/v1", "")}`;
      const body = options.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {};
      const headers = (options.headers ?? {}) as Record<string, string>;
      requests.push({ route, body, headers });
      const handler = routes[route];
      if (handler) return handler(body, headers);
      if (route === "GET /calls/active") return json({ call: null });
      if (route === "GET /callbacks/active") return json({ callback: null });
      return json({ error: { code: "not_found" } }, 404);
    },
    30000,
    { eventConnector: connector },
  );
  const fake = fakeEngine();
  sdk.callMedia = fake.engine;
  const calls = new SupportCallController(sdk);
  calls.enabled = enabled;
  return { sdk, calls, requests, streams, fake };
}

test("bootstrap carries the calls gate and it stays closed without media or the flag", async () => {
  assert.equal(normalizeBootstrap({}).calls.enabled, false);
  assert.equal(normalizeBootstrap({ calls: { enabled: true } }).calls.enabled, true);
  const off = harness({ "GET /calls/availability": () => json(availability()) }, false);
  await off.calls.prepare("a");
  assert.equal(off.calls.supported, false);
  assert.equal(off.calls.buttonVisible("a"), false);
  assert.equal(off.requests.length, 0);
  const noMedia = harness({ "GET /calls/availability": () => json(availability()) });
  noMedia.sdk.callMedia = null;
  await noMedia.calls.prepare("a");
  assert.equal(noMedia.requests.length, 0);
  const paused = harness({ "GET /calls/availability": () => json(availability({ state: "paused" })) });
  await paused.calls.prepare("a");
  assert.equal(paused.calls.buttonVisible("a"), false);
  const open = harness({ "GET /calls/availability": () => json(availability()) });
  await open.calls.prepare("a");
  assert.equal(open.calls.buttonVisible("a"), true);
  assert.equal(open.calls.buttonVisible("b"), false);
});

test("start, join, media with a header provider, captions, silence and hang up", async () => {
  const h = harness({
    "GET /calls/availability": () => json(availability()),
    "POST /conversations/a/calls": () => json(call(), 201),
    "POST /calls/c1/join": () => json({ call: call(), media }),
    "POST /calls/c1/still-here": () => new Response(null, { status: 204 }),
    "POST /calls/c1/end": () =>
      json(call("ended", { ended_reason: "caller_hangup", duration_seconds: 75 })),
  });
  const { calls, requests, streams, fake } = h;
  calls.deviceLabel = "iPhone";
  await calls.prepare("a");
  calls.tapCall("a");
  assert.equal(calls.phase, "start");
  await calls.confirmStart();
  const start = requests.find((item) => item.route === "POST /conversations/a/calls")!;
  assert.deepEqual(start.body, { media: "audio", recording_accepted: false });
  assert.ok(start.headers["Idempotency-Key"]);
  assert.deepEqual(requests.find((item) => item.route === "POST /calls/c1/join")!.body, {
    device_label: "iPhone",
  });
  const options = fake.state.started[0];
  assert.equal(options.callId, "c1");
  assert.equal(options.api.baseUrl, "https://api.example.test/support/native/v1");
  assert.deepEqual(await options.api.headers(), { Authorization: "Bearer access" });
  assert.equal(calls.phase, "connecting");
  assert.equal(calls.inputDeviceId, "d1");
  assert.equal(streams[0].url, "https://api.example.test/support/native/v1/calls/c1/events");

  calls.receive("call.updated", call("ai"));
  assert.equal(calls.phase, "ai");
  assert.equal(fake.state.syncs, 1);
  const announced: string[] = [];
  calls.announce = (text) => announced.push(text);
  streams[0].handlers.open(200);
  const segment = (text: string, final: boolean) =>
    `event: call.transcript\ndata: ${JSON.stringify({
      id: "s1",
      call_id: "c1",
      speaker: { kind: "ai", participant_id: "p-ai", display_name: "Assistant" },
      text,
      final,
      started_ms: 10,
      activity: { label: "Checked shop-api deploys" },
    })}\n\n`;
  streams[0].handlers.chunk(segment("I can", false));
  streams[0].handlers.chunk(segment("I can see the deploy.", true));
  assert.equal(calls.segments.length, 1);
  assert.equal(calls.segments[0].text, "I can see the deploy.");
  assert.equal(calls.segments[0].activity?.label, "Checked shop-api deploys");
  assert.deepEqual(announced, ["I can see the deploy."]);

  fake.emit({ type: "levels", levels: { "p-ai": 0.4 } });
  assert.equal(calls.speaking("p-ai"), true);
  fake.emit({ type: "connection", state: "reconnecting" });
  assert.equal(calls.phase, "reconnecting");
  assert.equal(calls.reconnectDetail.deadline_at, undefined);
  assert.equal(calls.reconnectDetail.reason, undefined);
  fake.emit({
    type: "reconnecting",
    deadline_at: "2026-12-06T10:02:00Z",
    reason: "network_changed",
    network: "cellular",
  });
  assert.equal(calls.reconnectDetail.network, "cellular");
  assert.equal(calls.reconnectDetail.deadline_at, "2026-12-06T10:02:00Z");
  fake.emit({ type: "connection", state: "connected" });
  assert.equal(calls.reconnectDetail.reason, undefined);
  assert.equal(calls.phase, "ai");
  calls.receive(
    "call.updated",
    call("reconnecting", {
      reconnect: { attempt: 1, max_attempts: 5, deadline_at: "2026-12-06T10:03:00Z", reason: "lost" },
    }),
  );
  assert.deepEqual(calls.reconnectDetail, { deadline_at: "2026-12-06T10:03:00Z", reason: "lost" });
  calls.receive("call.updated", call("ai"));

  assert.deepEqual(calls.audioRoutes, ["receiver", "speaker"]);
  assert.equal(calls.speakerAvailable, true);
  fake.emit({ type: "audioRoute", current: "receiver", available: ["receiver", "speaker", "bluetooth"] });
  await calls.toggleSpeaker();
  assert.equal(fake.state.route, "speaker");
  assert.equal(calls.audioRoute, "speaker");
  await calls.toggleSpeaker();
  assert.equal(fake.state.route, "bluetooth");
  fake.emit({ type: "audioRoute", current: "receiver", available: ["receiver"] });
  assert.equal(calls.speakerAvailable, false);

  streams[0].handlers.chunk(
    `event: call.silence_warning\ndata: ${JSON.stringify({ call_id: "c1", seconds_left: 30 })}\n\n`,
  );
  assert.equal(calls.silenceSecondsLeft, 30);
  await calls.stillHere();
  assert.equal(calls.silenceSecondsLeft, undefined);
  assert.ok(requests.some((item) => item.route === "POST /calls/c1/still-here"));

  calls.minimise();
  assert.equal(calls.stripVisible, true);
  calls.restore();
  await calls.hangUp();
  await tick();
  assert.deepEqual(requests.find((item) => item.route === "POST /calls/c1/end")!.body, {
    reason: "caller_hangup",
  });
  assert.equal(calls.phase, "ended");
  assert.equal(calls.presented, true);
  assert.equal(fake.state.left, 1);
  assert.equal(streams[0].closed, true);
  assert.equal(calls.stripVisible, false);
  calls.close();
  assert.equal(calls.phase, "hidden");
});

test("recording notice comes before the call and is accepted in the request", async () => {
  const h = harness({
    "GET /calls/availability": () =>
      json(availability({ recording: { enabled: true, retention_days: 30 } })),
    "POST /conversations/a/calls": () => json(call(), 201),
    "POST /calls/c1/join": () => json({ call: call(), media }),
  });
  await h.calls.prepare("a");
  h.calls.tapCall("a");
  await h.calls.confirmStart();
  assert.equal(h.calls.phase, "recordingNotice");
  assert.equal(h.requests.some((item) => item.route === "POST /conversations/a/calls"), false);
  await h.calls.confirmStart();
  assert.deepEqual(
    h.requests.find((item) => item.route === "POST /conversations/a/calls")!.body,
    { media: "audio", recording_accepted: true },
  );
});

test("availability states and errors map to honest screens", async () => {
  for (const [state, phase] of [
    ["closed", "closed"],
    ["sign_in_required", "signInRequired"],
    ["rate_limited", "rateLimited"],
  ] as const) {
    const h = harness({
      "GET /calls/availability": () => json(availability({ state, retry_after_seconds: 150 })),
    });
    await h.calls.prepare("a");
    h.calls.tapCall("a");
    assert.equal(h.calls.phase, phase);
    if (phase === "rateLimited") assert.equal(h.calls.rateLimitMinutes, 3);
  }
  const limited = harness({
    "GET /calls/availability": () => json(availability()),
    "POST /conversations/a/calls": () =>
      json({ error: { code: "call_rate_limited", details: { retry_after_seconds: 120 } } }, 429),
  });
  await limited.calls.prepare("a");
  limited.calls.tapCall("a");
  await limited.calls.confirmStart();
  assert.equal(limited.calls.phase, "rateLimited");
  assert.equal(limited.calls.rateLimitMinutes, 2);

  const elsewhere = harness({
    "GET /calls/availability": () => json(availability()),
    "POST /conversations/a/calls": () =>
      json({ error: { code: "call_active_elsewhere", details: { call_id: "c1" } } }, 409),
    "GET /calls/c1": () => json(call("ai")),
    "POST /calls/c1/move-here": () => json({ call: call("ai"), media }),
  });
  await elsewhere.calls.prepare("a");
  elsewhere.calls.tapCall("a");
  await elsewhere.calls.confirmStart();
  assert.equal(elsewhere.calls.phase, "activeElsewhere");
  await elsewhere.calls.moveHere();
  assert.equal(elsewhere.calls.phase, "ai");
  assert.equal(elsewhere.calls.joined, true);
  elsewhere.calls.receive("call.moved", { call_id: "c1" });
  await tick();
  assert.equal(elsewhere.calls.joined, false);
  assert.equal(elsewhere.fake.state.left, 1);
});

test("a refused microphone ends the call into chat and shows the mic screen", async () => {
  const h = harness({
    "GET /calls/availability": () => json(availability()),
    "POST /conversations/a/calls": () => json(call(), 201),
    "POST /calls/c1/join": () => json({ call: call(), media }),
    "POST /calls/c1/end": () => json(call("ended", { ended_reason: "switched_to_chat" })),
  });
  await h.calls.prepare("a");
  h.calls.tapCall("a");
  await h.calls.confirmStart();
  h.fake.emit({ type: "micPermission", state: "denied" });
  await tick();
  await tick();
  assert.equal(h.calls.phase, "micBlocked");
  assert.deepEqual(h.requests.find((item) => item.route === "POST /calls/c1/end")!.body, {
    reason: "switched_to_chat",
  });
});

test("openCall joins the requested call and consumes the request", async () => {
  const h = harness({
    "GET /calls/c1": () => json(call("ringing_person")),
    "POST /calls/c1/join": () => json({ call: call("person"), media }),
  });
  h.sdk.openCall("c1");
  assert.equal(h.sdk.callRequests.requested, "c1");
  assert.equal(await h.calls.open("c1"), "a");
  assert.equal(h.sdk.callRequests.requested, null);
  assert.equal(h.calls.phase, "person");
  assert.equal(h.calls.presented, true);
  assert.equal(h.fake.state.started.length, 1);
});

test("ended calls offer a callback and booking uses the slot", async () => {
  const h = harness({
    "GET /calls/availability": () => json(availability()),
    "GET /calls/callback-slots": () =>
      json({ timezone: "WAT", slots: [{ starts_at: "2026-12-06T15:30:00Z", label: "3:30 pm" }], queue_position: 2 }),
    "POST /conversations/a/callbacks": (body) =>
      json({ id: "cb1", conversation_id: "a", kind: body.kind, scheduled_for: body.scheduled_for ?? null, queue_position: null, state: "waiting", reminder_email: true }, 201),
    "DELETE /callbacks/cb1": () => new Response(null, { status: 204 }),
  });
  await h.calls.prepare("a");
  h.calls.receive("call.updated", call("ai"));
  h.calls.receive("call.ended", call("ended", { ended_reason: "no_answer", callback_offered: true }));
  assert.equal(h.calls.phase, "callbackOffer");
  await h.calls.offerCallback();
  assert.equal(h.calls.phase, "callbackOffer");
  assert.equal(h.calls.slots?.queue_position, 2);
  await h.calls.book(h.calls.slots!.slots[0]);
  assert.equal(h.calls.phase, "callbackBooked");
  assert.equal(h.calls.callback?.reminder_email, true);
  assert.deepEqual(
    h.requests.find((item) => item.route === "POST /conversations/a/callbacks")!.body,
    { kind: "slot", scheduled_for: "2026-12-06T15:30:00Z" },
  );
  await h.calls.cancelCallback();
  assert.equal(h.calls.callback, undefined);
  assert.equal(h.calls.presented, false);
});

test("media headers refresh a token that is about to expire", async () => {
  let refreshed = 0;
  const sdk = client(async (url) => {
    if (url.pathname.endsWith("/sessions/refresh")) {
      refreshed++;
      return json({
        access_token: "rotated",
        refresh_token: "r2",
        access_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      });
    }
    return json({});
  });
  sdk.restore({
    access_token: "old",
    refresh_token: "r1",
    access_expires_at: new Date(Date.now() + 10_000).toISOString(),
  });
  const api = sdk.callMediaApi();
  assert.deepEqual(await api.headers(), { Authorization: "Bearer rotated" });
  assert.deepEqual(await api.headers(), { Authorization: "Bearer rotated" });
  assert.equal(refreshed, 1);
});

test("call events on the main stream become call actions", () => {
  const action = classifySupportEvent({
    id: "e1",
    event: "x",
    data: JSON.stringify({ event_type: "call.updated", resource_type: "call", payload: call("ai") }),
  });
  assert.equal(action.kind, "call");
  assert.equal(action.kind === "call" && action.event, "call.updated");
  const direct = classifySupportEvent({ event: "call.transcript", data: JSON.stringify({ id: "s" }) });
  assert.equal(direct.kind, "call");
  assert.equal(classifySupportEvent({ event: "x", data: JSON.stringify({ event_type: "other" }) }).kind, "ignored");
});

test("call copy has the same placeholders in en, fr and pcm", () => {
  for (const key of supportCallTextKeys) {
    const [en, fr, pcm] = supportCallTextShape(key);
    assert.equal(fr, en, key);
    assert.equal(pcm, en, key);
  }
  assert.equal(supportCallCopy("fr")("attempt", 2, 3), "Tentative 2 sur 3 · audio seulement.");
  assert.equal(supportCallCopy("pcm")("callTitle", "Acme $&"), "Call Acme $& now");
});

test("rate limit wait reads in minutes, then rounded hours", () => {
  assert.equal(callWait(20), "20 min");
  assert.equal(callWait(60), "about 1 hour");
  assert.equal(callWait(1414), "about 24 hours");
});
