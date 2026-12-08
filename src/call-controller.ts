import type {
  SupportAudioDevice,
  SupportAudioRoute,
  SupportCallMediaEvent,
  SupportCallMediaSession,
  SupportCallNetwork,
  SupportReconnectReason,
} from "./call-media";
import {
  callbackWaiting,
  callIsLive,
  decodeCall,
  decodeCallback,
  decodeSegment,
  decodeSummary,
  type SupportCall,
  type SupportCallAvailability,
  type SupportCallback,
  type SupportCallbackSlot,
  type SupportCallbackSlots,
  type SupportCallSegment,
  type SupportCallSummary,
} from "./call-models";
import type { StackshiftSupportClient } from "./client";
import type { SupportEventConnection } from "./event-connector";
import { classifySupportEvent, SupportEventParser, type SupportEventAction } from "./events";
import { intentKey, SupportRequestError } from "./models";
import type { SupportRealtimeHandler } from "./realtime";

export type SupportCallPhase =
  | "hidden"
  | "start"
  | "recordingNotice"
  | "micBlocked"
  | "connecting"
  | "ai"
  | "ringingPerson"
  | "person"
  | "reconnecting"
  | "ended"
  | "dropped"
  | "callbackOffer"
  | "callbackBooked"
  | "activeElsewhere"
  | "closed"
  | "signInRequired"
  | "rateLimited"
  | "unavailable";
type Notice = Extract<
  SupportCallPhase,
  | "start"
  | "recordingNotice"
  | "micBlocked"
  | "activeElsewhere"
  | "closed"
  | "signInRequired"
  | "rateLimited"
  | "unavailable"
  | "callbackOffer"
  | "callbackBooked"
>;
export type SupportCallConnection = "connecting" | "connected" | "reconnecting" | "failed";
export type SupportReconnectDetail = {
  deadline_at?: string;
  reason?: SupportReconnectReason;
  network?: SupportCallNetwork;
};

const livePhases: ReadonlySet<SupportCallPhase> = new Set([
  "connecting",
  "ai",
  "ringingPerson",
  "person",
  "reconnecting",
]);
export const fullScreenPhases: ReadonlySet<SupportCallPhase> = new Set([
  ...livePhases,
  "ended",
  "dropped",
  "callbackOffer",
  "callbackBooked",
]);
export const phaseIsLive = (phase: SupportCallPhase) => livePhases.has(phase);

const controllers = new WeakMap<StackshiftSupportClient, SupportCallController>();

export class SupportCallController {
  static for(client: StackshiftSupportClient) {
    let controller = controllers.get(client);
    if (!controller) {
      controller = new SupportCallController(client);
      controllers.set(client, controller);
    }
    return controller;
  }

  enabled = false;
  deviceLabel?: string;
  announce?: (text: string) => void;
  availability?: SupportCallAvailability;
  availabilityConversationId?: string;
  call?: SupportCall;
  summary?: SupportCallSummary | null;
  notice?: Notice;
  rateLimitMinutes = 1;
  presented = false;
  conversationId?: string;
  segments: SupportCallSegment[] = [];
  connection?: SupportCallConnection;
  levels: Record<string, number> = {};
  inputLevel = 0;
  muted = false;
  captions = true;
  sharing = false;
  silenceSecondsLeft?: number;
  callback?: SupportCallback;
  slots?: SupportCallbackSlots;
  rated?: boolean;
  busy = false;
  failed = false;
  devices: SupportAudioDevice[] = [];
  audioRoute?: SupportAudioRoute;
  audioRoutes: SupportAudioRoute[] = [];
  private localReconnect?: SupportReconnectDetail;
  inputDeviceId?: string;
  transcriptShown = false;
  session?: SupportCallMediaSession;
  private version = 0;
  private listeners = new Set<() => void>();
  private mediaUnsubscribe?: () => void;
  private streamRun = 0;
  private streamConnection?: SupportEventConnection;
  private streamTimer?: ReturnType<typeof setTimeout>;
  private silenceTimer?: ReturnType<typeof setInterval>;
  private startKey?: string;
  private bookingKey?: string;
  private generation?: number;

  constructor(readonly client: StackshiftSupportClient) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = () => this.version;
  private changed() {
    this.version++;
    for (const listener of [...this.listeners]) listener();
  }

  get supported() {
    return this.enabled && this.client.callMedia !== null;
  }
  get joined() {
    return this.session !== undefined;
  }
  buttonVisible(conversationId?: string) {
    if (!this.supported || !conversationId) return false;
    if (callIsLive(this.call) && this.call?.conversation_id === conversationId) return true;
    return (
      this.availabilityConversationId === conversationId &&
      Boolean(this.availability?.enabled) &&
      this.availability?.state !== "paused"
    );
  }
  get phase(): SupportCallPhase {
    if (this.notice) return this.notice;
    const call = this.call;
    if (!call) return "hidden";
    if (!callIsLive(call)) {
      if (call.ended_reason === "dropped") return "dropped";
      if (call.callback_offered) return "callbackOffer";
      return "ended";
    }
    if (
      call.state === "reconnecting" ||
      this.connection === "reconnecting" ||
      this.localReconnect
    )
      return "reconnecting";
    if (call.state === "ai") return "ai";
    if (call.state === "ringing_person") return "ringingPerson";
    if (call.state === "person") return "person";
    return "connecting";
  }
  get reconnectDetail(): SupportReconnectDetail {
    if (this.localReconnect) return this.localReconnect;
    const server = this.call?.reconnect;
    return {
      deadline_at: server?.deadline_at ?? undefined,
      reason:
        server?.reason === "network_changed" || server?.reason === "lost"
          ? server.reason
          : undefined,
    };
  }
  get speakerAvailable() {
    return Boolean(this.session) && this.audioRoutes.length > 1;
  }
  get stripVisible() {
    return this.joined && callIsLive(this.call) && !this.presented;
  }
  get currentSummary() {
    return this.summary ?? this.call?.summary ?? null;
  }
  get screenShareAllowed() {
    return Boolean(
      this.call?.screen_share.allowed || this.availability?.screen_share_allowed,
    );
  }
  speaking(participantId?: string) {
    return Boolean(participantId && (this.levels[participantId] ?? 0) > 0.08);
  }

  readonly realtimeHandler: SupportRealtimeHandler = {
    event: (action: SupportEventAction) => {
      if (action.kind === "call") this.receive(action.event, action.payload);
      else if (action.kind === "resync") void this.refreshActive();
    },
    poll: () => {
      void this.refreshActive();
    },
  };

  async prepare(conversationId: string) {
    if (!this.supported) return;
    this.checkGeneration();
    const availability = await this.client
      .callAvailability(conversationId)
      .catch(() => undefined);
    if (availability) {
      this.availability = availability;
      this.availabilityConversationId = conversationId;
      this.changed();
    }
    if (!this.call) {
      const active = await this.client.activeCall().catch(() => null);
      if (active && callIsLive(active)) this.apply(active);
    }
    if (!this.callback) {
      const waiting = await this.client.activeCallback().catch(() => null);
      if (waiting && callbackWaiting(waiting)) {
        this.callback = waiting;
        this.changed();
      }
    }
  }

  tapCall(conversationId: string) {
    this.failed = false;
    if (this.call && callIsLive(this.call)) {
      if (!this.joined) this.notice = "activeElsewhere";
      this.conversationId = this.call.conversation_id;
      this.presented = true;
      this.changed();
      return;
    }
    this.conversationId = conversationId;
    if (this.call) this.resetCall();
    if (callbackWaiting(this.callback) && this.callback?.conversation_id === conversationId) {
      this.notice = "callbackBooked";
    } else {
      switch (this.availability?.state) {
        case "closed":
          this.notice = "closed";
          break;
        case "sign_in_required":
          this.notice = "signInRequired";
          break;
        case "rate_limited":
          this.rateLimitMinutes = minutes(this.availability.retry_after_seconds);
          this.notice = "rateLimited";
          break;
        case "open":
          this.notice = "start";
          break;
        default:
          this.notice = "unavailable";
      }
    }
    this.presented = true;
    this.changed();
  }

  async confirmStart() {
    const recording = Boolean(this.availability?.recording.enabled);
    if (recording && this.notice === "start") {
      this.notice = "recordingNotice";
      this.changed();
      return;
    }
    await this.begin(recording);
  }

  private async begin(recordingAccepted: boolean) {
    const conversationId = this.conversationId;
    if (!conversationId || this.busy) return;
    this.setBusy(true);
    this.failed = false;
    const key = (this.startKey ??= intentKey());
    try {
      const created = await this.client.startCall(conversationId, recordingAccepted, key);
      this.startKey = undefined;
      this.notice = undefined;
      this.segments = [];
      this.summary = undefined;
      this.rated = undefined;
      this.apply(created);
      await this.join(created.id, false);
    } catch (error) {
      await this.handle(error);
    } finally {
      this.setBusy(false);
    }
  }

  async open(callId: string): Promise<string | undefined> {
    if (!this.supported) return undefined;
    try {
      const value = await this.client.call(callId);
      this.resetCall();
      this.apply(value);
      this.conversationId = value.conversation_id;
      this.presented = true;
      this.changed();
      if (!callIsLive(value)) return value.conversation_id;
      this.setBusy(true);
      try {
        await this.join(callId, false);
      } finally {
        this.setBusy(false);
      }
      return value.conversation_id;
    } catch (error) {
      await this.handle(error);
      return this.call?.conversation_id;
    } finally {
      this.client.callRequests.consume(callId);
    }
  }

  async moveHere() {
    const call = this.call;
    if (!call || this.busy) return;
    this.setBusy(true);
    try {
      this.notice = undefined;
      await this.join(call.id, true);
    } catch (error) {
      await this.handle(error);
    } finally {
      this.setBusy(false);
    }
  }

  private async join(callId: string, move: boolean) {
    const joined = move
      ? await this.client.moveCallHere(callId)
      : await this.client.joinCall(callId, this.deviceLabel);
    this.apply(joined.call);
    const engine = this.client.callMedia;
    if (!engine) throw new SupportRequestError(401);
    try {
      const session = await engine.start(joined.media, {
        callId,
        api: this.client.callMediaApi(),
        ...(this.inputDeviceId ? { inputDeviceId: this.inputDeviceId } : {}),
      });
      this.attach(session, callId);
    } catch {
      await this.client.endCall(callId, "switched_to_chat").catch(() => undefined);
      this.resetCall();
      this.notice = "unavailable";
      this.changed();
    }
  }

  private attach(session: SupportCallMediaSession, callId: string) {
    this.mediaUnsubscribe?.();
    this.session = session;
    this.connection = "connecting";
    this.devices = session.inputDevices();
    this.inputDeviceId ??= this.devices[0]?.id;
    session.setMuted(this.muted);
    this.mediaUnsubscribe = session.subscribe((event) => this.media(event));
    void Promise.resolve()
      .then(() => session.audioRoutes())
      .then((routes) => {
        if (this.session !== session || this.audioRoutes.length) return;
        this.audioRoutes = routes;
        this.changed();
      })
      .catch(() => undefined);
    this.openStream(callId);
    this.changed();
  }

  private media(event: SupportCallMediaEvent) {
    switch (event.type) {
      case "connection":
        this.connection = event.state;
        if (event.state === "connected") this.localReconnect = undefined;
        if (
          event.state === "failed" &&
          this.call &&
          callIsLive(this.call) &&
          this.call.state !== "reconnecting"
        )
          void this.refreshActive();
        break;
      case "micPermission":
        if (event.state !== "granted") void this.micBlocked();
        return;
      case "levels":
        this.levels = event.levels;
        break;
      case "inputLevel":
        this.inputLevel = event.level;
        break;
      case "shareEnded":
        this.sharing = false;
        break;
      case "audioRoute":
        this.audioRoute = event.current;
        this.audioRoutes = event.available;
        break;
      case "reconnecting":
        this.localReconnect = {
          deadline_at: event.deadline_at,
          reason: event.reason,
          network: event.network,
        };
        break;
    }
    this.changed();
  }

  private async micBlocked() {
    const id = this.call?.id;
    await this.leaveMedia();
    if (id) await this.client.endCall(id, "switched_to_chat").catch(() => undefined);
    this.resetCall();
    this.notice = "micBlocked";
    this.presented = true;
    this.changed();
  }

  receive(event: string, payload: unknown) {
    const callId = (payload as { call_id?: unknown } | null)?.call_id;
    switch (event) {
      case "call.updated":
      case "call.ended": {
        const value = decodeCall(payload);
        if (!value) return;
        if (this.call && this.call.id !== value.id) return;
        if (!this.call && !callIsLive(value)) return;
        this.apply(value);
        return;
      }
      case "call.moved":
        if (!this.call || callId !== this.call.id) return;
        void this.leaveMedia();
        this.presented = false;
        this.changed();
        return;
      case "call.summary": {
        if (!this.call || callId !== this.call.id) return;
        this.summary = decodeSummary((payload as { summary?: unknown }).summary);
        this.changed();
        return;
      }
      case "callback.updated": {
        const value = decodeCallback(payload);
        if (!value) return;
        const waiting = callbackWaiting(value);
        this.callback = waiting ? value : undefined;
        if (!waiting && this.notice === "callbackBooked") this.notice = undefined;
        this.changed();
        return;
      }
      case "call.transcript": {
        const value = decodeSegment(payload);
        if (!value || value.call_id !== this.call?.id) return;
        this.upsert(value);
        return;
      }
      case "call.silence_warning": {
        if (!this.call || callId !== this.call.id) return;
        const seconds = (payload as { seconds_left?: unknown }).seconds_left;
        this.warnSilence(typeof seconds === "number" ? seconds : 0);
        return;
      }
    }
  }

  private apply(value: SupportCall) {
    const wasJoined = this.joined;
    this.call = value;
    this.conversationId ??= value.conversation_id;
    if (value.state !== "reconnecting" && this.connection !== "reconnecting")
      this.localReconnect = undefined;
    if (value.summary?.status === "ready" || !this.summary) this.summary = value.summary;
    if (!value.screen_share.active && this.sharing && value.state === "ended")
      this.sharing = false;
    if (callIsLive(value)) {
      void this.session?.syncTracks().catch(() => undefined);
      this.changed();
      return;
    }
    this.clearSilence();
    void this.leaveMedia();
    if (value.ended_reason === "moved") this.presented = false;
    else if (wasJoined) this.presented = true;
    if (value.callback_offered && !this.slots) void this.loadSlots();
    this.changed();
  }

  private upsert(segment: SupportCallSegment) {
    const index = this.segments.findIndex((item) => item.id === segment.id);
    if (index >= 0) this.segments = this.segments.map((item, at) => (at === index ? segment : item));
    else
      this.segments = [...this.segments, segment].sort(
        (a, b) => a.started_ms - b.started_ms,
      );
    if (segment.final && segment.speaker.kind !== "contact" && this.captions)
      this.announce?.(segment.text);
    this.changed();
  }

  private warnSilence(seconds: number) {
    this.clearSilence();
    this.silenceSecondsLeft = Math.max(0, seconds);
    this.silenceTimer = setInterval(() => {
      const left = this.silenceSecondsLeft;
      if (left === undefined || left <= 0) {
        clearInterval(this.silenceTimer);
        return;
      }
      this.silenceSecondsLeft = left - 1;
      this.changed();
    }, 1000);
    this.changed();
  }

  private clearSilence() {
    clearInterval(this.silenceTimer);
    this.silenceTimer = undefined;
    this.silenceSecondsLeft = undefined;
  }

  async stillHere() {
    const call = this.call;
    if (!call) return;
    this.clearSilence();
    this.changed();
    await this.client.stillHere(call.id).catch(() => undefined);
  }

  async requestPerson() {
    const call = this.call;
    if (!call || this.busy) return;
    this.setBusy(true);
    try {
      this.apply(await this.client.requestPerson(call.id));
    } catch {
      return;
    } finally {
      this.setBusy(false);
    }
  }

  async hangUp() {
    const call = this.call;
    if (!call) return;
    this.clearSilence();
    try {
      this.apply(await this.client.endCall(call.id, "caller_hangup"));
    } catch (error) {
      await this.leaveMedia();
      await this.handle(error);
    }
  }

  async continueInChat() {
    const call = this.call;
    if (!call) return;
    await this.client.endCall(call.id, "switched_to_chat").catch(() => undefined);
    await this.leaveMedia();
    this.resetCall();
    this.presented = false;
    this.changed();
  }

  setMuted(value: boolean) {
    this.muted = value;
    this.session?.setMuted(value);
    this.changed();
  }

  setInputDevice(id: string) {
    this.inputDeviceId = id;
    this.session?.setInputDevice(id);
    this.changed();
  }

  async toggleSpeaker() {
    const session = this.session;
    if (!session) return;
    const target: SupportAudioRoute | undefined =
      this.audioRoute === "speaker"
        ? (["wired", "bluetooth", "receiver"] as const).find((route) =>
            this.audioRoutes.includes(route),
          )
        : "speaker";
    if (!target || !this.audioRoutes.includes(target)) return;
    try {
      await session.setAudioRoute(target);
      if (this.session !== session) return;
      this.audioRoute = target;
      this.changed();
    } catch {
      return;
    }
  }

  toggleCaptions() {
    this.captions = !this.captions;
    this.changed();
  }

  async toggleShare() {
    const session = this.session;
    if (!session) return;
    if (this.sharing) {
      session.stopScreenShare();
      this.sharing = false;
      this.changed();
      return;
    }
    try {
      await session.startScreenShare();
      this.sharing = true;
    } catch {
      this.sharing = false;
    }
    this.changed();
  }

  async rate(helpful: boolean) {
    const call = this.call;
    if (!call || this.rated !== undefined) return;
    this.rated = helpful;
    this.changed();
    try {
      await this.client.rateCall(call.id, helpful);
    } catch {
      this.rated = undefined;
      this.changed();
    }
  }

  async showTranscript() {
    const call = this.call;
    if (!call) return;
    this.transcriptShown = true;
    this.changed();
    const values = await this.client.callTranscript(call.id).catch(() => undefined);
    if (values) {
      this.segments = values;
      this.changed();
    }
  }

  async offerCallback() {
    this.notice = "callbackOffer";
    if (this.call) this.conversationId = this.call.conversation_id;
    this.changed();
    await this.loadSlots();
  }

  private async loadSlots() {
    const slots = await this.client.callbackSlots(today()).catch(() => undefined);
    if (slots) {
      this.slots = slots;
      this.changed();
    }
  }

  async book(slot?: SupportCallbackSlot) {
    const target = this.conversationId ?? this.call?.conversation_id;
    if (!target || this.busy) return;
    this.setBusy(true);
    const key = (this.bookingKey ??= intentKey());
    try {
      this.callback = await this.client.bookCallback(target, slot?.starts_at, key);
      this.bookingKey = undefined;
      this.notice = "callbackBooked";
    } catch (error) {
      await this.handle(error);
    } finally {
      this.setBusy(false);
    }
  }

  async cancelCallback() {
    const callback = this.callback;
    if (!callback || this.busy) return;
    this.setBusy(true);
    try {
      await this.client.cancelCallback(callback.id);
      this.callback = undefined;
      this.notice = undefined;
      this.presented = false;
    } catch {
      this.failed = true;
    } finally {
      this.setBusy(false);
    }
  }

  minimise() {
    this.presented = false;
    this.changed();
  }

  restore() {
    this.presented = true;
    this.changed();
  }

  close() {
    this.presented = false;
    if (!callIsLive(this.call)) this.resetCall();
    else this.notice = undefined;
    this.changed();
  }

  callAgain() {
    const target = this.call?.conversation_id ?? this.conversationId;
    this.resetCall();
    this.conversationId = target;
    this.notice = "start";
    this.changed();
  }

  async refreshActive() {
    if (!this.supported) return;
    this.checkGeneration();
    if (this.call) {
      const value = await this.client.call(this.call.id).catch(() => undefined);
      if (value) this.apply(value);
    } else {
      const active = await this.client.activeCall().catch(() => null);
      if (active && callIsLive(active)) this.apply(active);
    }
  }

  private async handle(error: unknown) {
    if (!(error instanceof SupportRequestError) || error.status === 401) {
      this.failed = true;
      this.changed();
      return;
    }
    const details = error.details;
    switch (error.code) {
      case "calls_unavailable":
        this.notice = details.reason === "closed" ? "closed" : "unavailable";
        if (details.reason === "paused" && this.conversationId)
          await this.prepare(this.conversationId);
        break;
      case "sign_in_required":
        this.notice = "signInRequired";
        break;
      case "call_rate_limited":
        this.rateLimitMinutes = minutes(
          typeof details.retry_after_seconds === "number"
            ? details.retry_after_seconds
            : null,
        );
        this.notice = "rateLimited";
        break;
      case "plan_upgrade_required":
        this.notice = "unavailable";
        break;
      case "call_active_elsewhere": {
        const id = typeof details.call_id === "string" ? details.call_id : undefined;
        const value = id ? await this.client.call(id).catch(() => undefined) : undefined;
        if (value) {
          this.call = value;
          this.conversationId = value.conversation_id;
        }
        this.notice = "activeElsewhere";
        break;
      }
      case "call_not_active": {
        const current = this.call;
        const value = current
          ? await this.client.call(current.id).catch(() => undefined)
          : undefined;
        if (value) this.apply(value);
        else {
          this.resetCall();
          this.presented = false;
        }
        break;
      }
      default:
        this.failed = true;
    }
    this.changed();
  }

  private async leaveMedia() {
    this.stopStream();
    this.mediaUnsubscribe?.();
    this.mediaUnsubscribe = undefined;
    const active = this.session;
    this.session = undefined;
    this.connection = undefined;
    this.levels = {};
    this.inputLevel = 0;
    this.sharing = false;
    this.audioRoute = undefined;
    this.audioRoutes = [];
    this.localReconnect = undefined;
    this.changed();
    await active?.leave().catch(() => undefined);
  }

  private resetCall() {
    this.call = undefined;
    this.summary = undefined;
    this.notice = undefined;
    this.segments = [];
    this.rated = undefined;
    this.transcriptShown = false;
    this.clearSilence();
    this.failed = false;
    this.startKey = undefined;
  }

  private setBusy(value: boolean) {
    this.busy = value;
    this.changed();
  }

  private checkGeneration() {
    const current = this.client.generation;
    const previous = this.generation;
    this.generation = current;
    if (previous === undefined || previous === current) return;
    void this.leaveMedia();
    this.resetCall();
    this.callback = undefined;
    this.availability = undefined;
    this.availabilityConversationId = undefined;
    this.presented = false;
    this.changed();
  }

  private openStream(callId: string) {
    this.stopStream();
    const run = this.streamRun;
    let attempt = 0;
    const live = () =>
      run === this.streamRun &&
      this.call?.id === callId &&
      callIsLive(this.call) &&
      this.joined;
    const retry = async (unauthorized: boolean) => {
      this.streamConnection = undefined;
      if (unauthorized) await this.client.refresh().catch(() => undefined);
      if (!live()) return;
      const values = await this.client.callTranscript(callId).catch(() => undefined);
      if (!live()) return;
      if (values) {
        this.segments = values;
        this.changed();
      }
      attempt++;
      this.streamTimer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** (attempt - 1)));
    };
    const connect = () => {
      this.streamTimer = undefined;
      if (!live()) return;
      const parser = new SupportEventParser();
      let unauthorized = false;
      const connection = this.client.openCallEvents(callId, {
        open: (status) => {
          if (run !== this.streamRun) return;
          if (status >= 200 && status < 300) attempt = 0;
          else if (status === 401 || status === 403) unauthorized = true;
        },
        chunk: (text) => {
          for (const frame of parser.feed(text)) {
            if (run !== this.streamRun) return;
            const action = classifySupportEvent(frame);
            if (action.kind === "call") this.receive(action.event, action.payload);
          }
        },
        close: () => {
          if (run === this.streamRun) void retry(unauthorized);
        },
      });
      if (run !== this.streamRun) connection?.close();
      else if (connection) this.streamConnection = connection;
      else void retry(false);
    };
    connect();
  }

  private stopStream() {
    this.streamRun++;
    clearTimeout(this.streamTimer);
    this.streamTimer = undefined;
    const connection = this.streamConnection;
    this.streamConnection = undefined;
    connection?.close();
  }
}

export function minutes(seconds: number | null | undefined) {
  return Math.max(1, Math.ceil((seconds ?? 60) / 60));
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
