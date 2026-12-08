import { NativeEventEmitter, NativeModules } from "react-native";

export type CallConnectionState = "connecting" | "connected" | "reconnecting" | "failed";
export type CallMicPermission = "granted" | "denied" | "unavailable";
export type CallAudioRoute = "receiver" | "speaker" | "bluetooth" | "wired";
export type CallReconnectReason = "network_changed" | "lost";
export type CallNetwork = "wifi" | "cellular" | "ethernet" | "unknown";
export type CallMediaEvent =
  | { type: "connection"; state: CallConnectionState }
  | { type: "micPermission"; permission: CallMicPermission }
  | { type: "levels"; levels: Record<string, number> }
  | { type: "inputLevel"; level: number }
  | { type: "shareEnded" }
  | { type: "audioRoute"; current: CallAudioRoute; available: CallAudioRoute[] }
  | { type: "reconnecting"; deadline_at: string; reason: CallReconnectReason; network: CallNetwork };
export type CallInputDevice = { id: string; label: string };
export type CallMediaHeaders =
  | Record<string, string>
  | (() => Promise<Record<string, string>> | Record<string, string>);
export type CallMediaOptions = {
  inputDeviceId?: string;
  callId?: string;
  api?: { baseUrl: string; headers?: CallMediaHeaders };
  listenOnly?: boolean;
};
export type CallMediaJoin = { provider: string; expires_at?: string | null; payload: Record<string, unknown> };
export type SupportCallJoin = { call: Record<string, unknown>; media: CallMediaJoin };
export type SupportCallCapabilities = { system_call_ui: boolean; voip_push: boolean; full_screen: boolean };
export type SupportCallsOptions = {
  appId?: string;
  voipPushEnabled?: boolean;
  callKitAllowed?: boolean;
  displayName?: string;
  pathPrefix?: string;
};
export type SupportCallsAccessToken = (forceRefresh: boolean) => Promise<string>;

type NativeCalls = {
  configure(options: Record<string, unknown>): Promise<null>;
  provideAccessToken(requestId: string, token: string | null): void;
  provideMediaHeaders(requestId: string, headers: Record<string, string> | null): void;
  setAlertDeviceToken(token: string): Promise<null>;
  capabilities(): Promise<SupportCallCapabilities>;
  handlePush(data: Record<string, unknown>): Promise<boolean>;
  join(callId: string, deviceLabel: string | null): Promise<SupportCallJoin>;
  decline(callId: string): Promise<null>;
  reportEnded(callId: string): Promise<null>;
  start(join: CallMediaJoin, options: Record<string, unknown>): Promise<{ sessionId: string; callId: string; participantId: string }>;
  syncTracks(sessionId: string): Promise<null>;
  audioRoutes(sessionId: string): Promise<string[]>;
  setAudioRoute(sessionId: string, route: CallAudioRoute): Promise<null>;
  setMuted(sessionId: string, muted: boolean): Promise<null>;
  setInputDevice(sessionId: string, id: string): Promise<null>;
  inputDevices(sessionId: string): Promise<CallInputDevice[]>;
  startScreenShare(sessionId: string): Promise<null>;
  stopScreenShare(sessionId: string): Promise<null>;
  leave(sessionId: string): Promise<null>;
};

export type NativeCallMessage = {
  kind?: string;
  sessionId?: string;
  type?: string;
  value?: unknown;
  requestId?: string;
  forceRefresh?: boolean;
  callId?: string;
  key?: string;
};

export const EVENT_NAME = "StackshiftSupportCallsEvent";

const states: readonly string[] = ["connecting", "connected", "reconnecting", "failed"];
const routes: readonly string[] = ["receiver", "speaker", "bluetooth", "wired"];
const networks: readonly string[] = ["wifi", "cellular", "ethernet", "unknown"];
const permissions: readonly string[] = ["granted", "denied", "unavailable"];

export function parseMediaEvent(message: NativeCallMessage): CallMediaEvent | null {
  const value = message.value;
  switch (message.type) {
    case "connection":
      return typeof value === "string" && states.includes(value)
        ? { type: "connection", state: value as CallConnectionState }
        : null;
    case "micPermission":
      return typeof value === "string" && permissions.includes(value)
        ? { type: "micPermission", permission: value as CallMicPermission }
        : null;
    case "levels": {
      if (!value || typeof value !== "object") return null;
      const levels: Record<string, number> = {};
      for (const [key, level] of Object.entries(value as Record<string, unknown>)) {
        if (typeof level === "number") levels[key] = level;
      }
      return { type: "levels", levels };
    }
    case "inputLevel":
      return typeof value === "number" ? { type: "inputLevel", level: value } : null;
    case "shareEnded":
      return { type: "shareEnded" };
    case "audioRoute": {
      if (!value || typeof value !== "object") return null;
      const { current, available } = value as { current?: unknown; available?: unknown };
      if (typeof current !== "string" || !routes.includes(current)) return null;
      return {
        type: "audioRoute",
        current: current as CallAudioRoute,
        available: (Array.isArray(available) ? available : []).filter(
          (route): route is CallAudioRoute => typeof route === "string" && routes.includes(route),
        ),
      };
    }
    case "reconnecting": {
      if (!value || typeof value !== "object") return null;
      const { deadline_at, reason, network } = value as Record<string, unknown>;
      if (typeof deadline_at !== "string") return null;
      return {
        type: "reconnecting",
        deadline_at,
        reason: reason === "network_changed" ? "network_changed" : "lost",
        network: typeof network === "string" && networks.includes(network) ? (network as CallNetwork) : "unknown",
      };
    }
    default:
      return null;
  }
}

function native(): NativeCalls {
  const module = NativeModules.StackshiftSupportCalls as NativeCalls | undefined;
  if (!module) throw new Error("not_linked");
  return module;
}

type Listener = (event: CallMediaEvent) => void;

const sessionListeners = new Map<string, Set<Listener>>();
const early = new Map<string, CallMediaEvent[]>();
const headerProviders = new Map<string, () => Promise<Record<string, string>> | Record<string, string>>();
let headerKeys = 0;

function registerHeaders(provider: () => Promise<Record<string, string>> | Record<string, string>) {
  const key = `h${++headerKeys}`;
  headerProviders.set(key, provider);
  return key;
}

export function releaseHeaders(key: string | null) {
  if (key) headerProviders.delete(key);
}
let accessToken: SupportCallsAccessToken | undefined;
let subscribed = false;

export function handleNativeMessage(message: NativeCallMessage) {
  switch (message.kind) {
    case "media": {
      const event = parseMediaEvent(message);
      if (!event || !message.sessionId) return;
      const listeners = sessionListeners.get(message.sessionId);
      if (listeners) {
        listeners.forEach((listener) => listener(event));
      } else {
        const queue = early.get(message.sessionId) ?? [];
        queue.push(event);
        early.set(message.sessionId, queue.slice(-20));
      }
      return;
    }
    case "accessToken": {
      const requestId = message.requestId;
      if (!requestId) return;
      const provider = accessToken;
      if (!provider) {
        native().provideAccessToken(requestId, null);
        return;
      }
      provider(message.forceRefresh === true).then(
        (token) => native().provideAccessToken(requestId, token),
        () => native().provideAccessToken(requestId, null),
      );
      return;
    }
    case "mediaHeaders": {
      const requestId = message.requestId;
      if (!requestId) return;
      const provider = message.key ? headerProviders.get(message.key) : undefined;
      if (!provider) {
        native().provideMediaHeaders(requestId, null);
        return;
      }
      Promise.resolve()
        .then(provider)
        .then(
          (headers) => native().provideMediaHeaders(requestId, headers),
          () => native().provideMediaHeaders(requestId, null),
        );
      return;
    }
    case "openCall":
      if (message.callId) SupportCalls.onOpenCall?.(message.callId);
      return;
    case "callEndedBySystem":
      if (message.callId) SupportCalls.onCallEndedBySystem?.(message.callId);
      return;
  }
}

function subscribe() {
  if (subscribed) return;
  subscribed = true;
  new NativeEventEmitter(NativeModules.StackshiftSupportCalls).addListener(EVENT_NAME, handleNativeMessage);
}

export const SupportCalls = {
  onOpenCall: undefined as ((callId: string) => void) | undefined,
  onCallEndedBySystem: undefined as ((callId: string) => void) | undefined,

  async configure(apiOrigin: string, token: SupportCallsAccessToken, options: SupportCallsOptions = {}) {
    accessToken = token;
    subscribe();
    await native().configure({
      apiOrigin,
      pathPrefix: options.pathPrefix ?? "/support/native/v1",
      appId: options.appId ?? null,
      voipPushEnabled: options.voipPushEnabled ?? false,
      callKitAllowed: options.callKitAllowed ?? null,
      displayName: options.displayName ?? null,
    });
  },

  async setAlertDeviceToken(token: string) {
    await native().setAlertDeviceToken(token);
  },

  capabilities() {
    return native().capabilities();
  },

  handlePush(data: Record<string, unknown>) {
    return native().handlePush(data);
  },

  join(callId: string, deviceLabel?: string) {
    return native().join(callId, deviceLabel ?? null);
  },

  async decline(callId: string) {
    await native().decline(callId);
  },

  async reportEnded(callId: string) {
    await native().reportEnded(callId);
  },
};

export class CallMediaSession {
  readonly id: string;
  readonly callId: string;
  readonly participantId: string;
  private readonly headersKey: string | null;

  constructor(id: string, callId: string, participantId: string, headersKey: string | null = null) {
    this.id = id;
    this.callId = callId;
    this.participantId = participantId;
    this.headersKey = headersKey;
  }

  events(listener: Listener): () => void {
    const set = sessionListeners.get(this.id) ?? new Set<Listener>();
    set.add(listener);
    sessionListeners.set(this.id, set);
    const queued = early.get(this.id) ?? [];
    early.delete(this.id);
    queued.forEach(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) sessionListeners.delete(this.id);
    };
  }

  async setMuted(muted: boolean) {
    await native().setMuted(this.id, muted);
  }

  async setInputDevice(id: string) {
    await native().setInputDevice(this.id, id);
  }

  inputDevices() {
    return native().inputDevices(this.id);
  }

  async syncTracks() {
    await native().syncTracks(this.id);
  }

  async audioRoutes(): Promise<CallAudioRoute[]> {
    return (await native().audioRoutes(this.id)).filter((route): route is CallAudioRoute => routes.includes(route));
  }

  async setAudioRoute(route: CallAudioRoute) {
    await native().setAudioRoute(this.id, route);
  }

  async startScreenShare() {
    await native().startScreenShare(this.id);
  }

  async stopScreenShare() {
    await native().stopScreenShare(this.id);
  }

  async leave() {
    try {
      await native().leave(this.id);
    } finally {
      sessionListeners.delete(this.id);
      early.delete(this.id);
      releaseHeaders(this.headersKey);
    }
  }
}

export const CallMedia = {
  async start(join: CallMediaJoin, options: CallMediaOptions = {}) {
    subscribe();
    const headers = options.api?.headers;
    const headersKey = typeof headers === "function" ? registerHeaders(headers) : null;
    try {
      const result = await native().start(join, {
        inputDeviceId: options.inputDeviceId ?? null,
        callId: options.callId ?? null,
        api: options.api
          ? {
              baseUrl: options.api.baseUrl,
              headers: typeof headers === "object" ? headers : {},
              headersKey,
            }
          : null,
        listenOnly: options.listenOnly ?? false,
      });
      return new CallMediaSession(result.sessionId, result.callId, result.participantId, headersKey);
    } catch (error) {
      releaseHeaders(headersKey);
      throw error;
    }
  },
};

export type SupportMediaJoin = { provider: string; expires_at: string; payload: unknown };
export type SupportCallMediaOptions = {
  callId: string;
  api: { baseUrl: string; headers?: CallMediaHeaders };
  inputDeviceId?: string;
  listenOnly?: boolean;
};
export type SupportCallMediaEvent =
  | { type: "connection"; state: CallConnectionState }
  | { type: "micPermission"; state: CallMicPermission }
  | { type: "levels"; levels: Record<string, number> }
  | { type: "inputLevel"; level: number }
  | { type: "shareEnded" }
  | { type: "audioRoute"; current: CallAudioRoute; available: CallAudioRoute[] }
  | { type: "reconnecting"; deadline_at: string; reason: CallReconnectReason; network: CallNetwork };
export type SupportCallMediaSession = {
  subscribe(listener: (event: SupportCallMediaEvent) => void): () => void;
  setMuted(muted: boolean): void;
  setInputDevice(id: string): void;
  inputDevices(): CallInputDevice[];
  audioRoutes(): Promise<CallAudioRoute[]>;
  setAudioRoute(route: CallAudioRoute): Promise<void>;
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
  syncTracks(): Promise<void>;
  leave(): Promise<void>;
};
export type SupportCallMediaEngine = {
  start(join: SupportMediaJoin, options: SupportCallMediaOptions): Promise<SupportCallMediaSession>;
};
export type SupportCallsClient = {
  readonly apiOrigin: string;
  readonly currentSession?: { access_token: string };
  refresh(): Promise<{ access_token: string }>;
  callMedia: SupportCallMediaEngine | null;
  openCall(callId: string): void;
};

export function toSupportEvent(event: CallMediaEvent): SupportCallMediaEvent {
  return event.type === "micPermission" ? { type: "micPermission", state: event.permission } : event;
}

function blockedSession(state: CallMicPermission): SupportCallMediaSession {
  return {
    subscribe(listener) {
      listener({ type: "micPermission", state });
      return () => undefined;
    },
    setMuted() {},
    setInputDevice() {},
    inputDevices: () => [],
    audioRoutes: () => Promise.resolve([]),
    setAudioRoute: () => Promise.reject(new Error("left")),
    startScreenShare: () => Promise.reject(new Error("left")),
    stopScreenShare() {},
    syncTracks: () => Promise.resolve(),
    leave: () => Promise.resolve(),
  };
}

function adapt(session: CallMediaSession, initial: CallInputDevice[]): SupportCallMediaSession {
  let devices = initial;
  const ignore = () => undefined;
  return {
    subscribe: (listener) =>
      session.events((event) => listener(toSupportEvent(event))),
    setMuted: (muted) => void session.setMuted(muted).catch(ignore),
    setInputDevice: (id) =>
      void session
        .setInputDevice(id)
        .then(() => session.inputDevices())
        .then((list) => (devices = list), ignore),
    inputDevices: () => devices,
    audioRoutes: () => session.audioRoutes(),
    setAudioRoute: (route) => session.setAudioRoute(route),
    startScreenShare: () => session.startScreenShare(),
    stopScreenShare: () => void session.stopScreenShare().catch(ignore),
    syncTracks: () => session.syncTracks(),
    leave: () => session.leave(),
  };
}

function errorCode(error: unknown) {
  return typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
}

export const StackshiftSupportCalls = {
  engine(): SupportCallMediaEngine {
    return {
      async start(join, options) {
        try {
          const session = await CallMedia.start(
            { provider: join.provider, expires_at: join.expires_at, payload: (join.payload ?? {}) as Record<string, unknown> },
            { inputDeviceId: options.inputDeviceId, callId: options.callId, api: options.api, listenOnly: options.listenOnly },
          );
          return adapt(session, await session.inputDevices());
        } catch (error) {
          const code = errorCode(error);
          if (code === "mic_denied") return blockedSession("denied");
          if (code === "mic_unavailable") return blockedSession("unavailable");
          throw error;
        }
      },
    };
  },

  async configureClient(client: SupportCallsClient, options: SupportCallsOptions = {}) {
    await SupportCalls.configure(
      client.apiOrigin,
      async (force) => {
        const current = client.currentSession;
        if (!force && current) return current.access_token;
        return (await client.refresh()).access_token;
      },
      options,
    );
    client.callMedia = StackshiftSupportCalls.engine();
    SupportCalls.onOpenCall = (callId) => client.openCall(callId);
  },
};
