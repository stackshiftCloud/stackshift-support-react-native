export type SupportMediaJoin = { provider: string; expires_at: string; payload: unknown };

export type SupportCallMediaOptions = {
  callId: string;
  api: {
    baseUrl: string;
    headers: () => Promise<Record<string, string>> | Record<string, string>;
  };
  inputDeviceId?: string;
  listenOnly?: boolean;
};

export type SupportAudioDevice = { id: string; label: string };

export type SupportAudioRoute = "receiver" | "speaker" | "bluetooth" | "wired";
export type SupportReconnectReason = "network_changed" | "lost";
export type SupportCallNetwork = "wifi" | "cellular" | "ethernet" | "unknown";

export type SupportCallMediaEvent =
  | { type: "connection"; state: "connecting" | "connected" | "reconnecting" | "failed" }
  | { type: "micPermission"; state: "granted" | "denied" | "unavailable" }
  | { type: "levels"; levels: Record<string, number> }
  | { type: "inputLevel"; level: number }
  | { type: "shareEnded" }
  | { type: "audioRoute"; current: SupportAudioRoute; available: SupportAudioRoute[] }
  | {
      type: "reconnecting";
      deadline_at: string;
      reason: SupportReconnectReason;
      network: SupportCallNetwork;
    };

export interface SupportCallMediaSession {
  subscribe(listener: (event: SupportCallMediaEvent) => void): () => void;
  setMuted(muted: boolean): void;
  setInputDevice(id: string): void;
  inputDevices(): SupportAudioDevice[];
  audioRoutes(): Promise<SupportAudioRoute[]>;
  setAudioRoute(route: SupportAudioRoute): Promise<void>;
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
  syncTracks(): Promise<void>;
  leave(): Promise<void>;
}

export interface SupportCallMediaEngine {
  start(join: SupportMediaJoin, options: SupportCallMediaOptions): Promise<SupportCallMediaSession>;
}

export class SupportCallRequests {
  private pending: string | null = null;
  private listeners = new Set<(callId: string | null) => void>();
  get requested(): string | null {
    return this.pending;
  }
  open(callId: string): void {
    this.pending = callId;
    this.listeners.forEach((listener) => listener(callId));
  }
  consume(callId: string): void {
    if (this.pending !== callId) return;
    this.pending = null;
    this.listeners.forEach((listener) => listener(null));
  }
  subscribe(listener: (callId: string | null) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
