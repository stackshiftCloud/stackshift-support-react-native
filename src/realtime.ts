import type {
  SupportEventConnection,
  SupportEventConnector,
} from "./event-connector";
import {
  classifySupportEvent,
  SupportEventParser,
  type SupportEventAction,
  type SupportEventFrame,
} from "./events";

export type SupportRealtimeTiming = {
  baseMs: number;
  capMs: number;
  fallbackMs: number;
  random: () => number;
};

export const defaultRealtimeTiming: SupportRealtimeTiming = {
  baseMs: 1000,
  capMs: 30_000,
  fallbackMs: 30_000,
  random: Math.random,
};

export type SupportRealtimeHandler = {
  event(action: SupportEventAction): void;
  poll(): void;
};

type RealtimeClient = {
  readonly apiOrigin: string;
  readonly generation: number;
  readonly currentSession?: { access_token: string };
  refresh(): Promise<unknown>;
  subscribe(listener: () => void): () => void;
};

export class SupportRealtime {
  cursor?: string;
  connected = false;
  ticketsRevision = 0;
  private handlers = new Set<SupportRealtimeHandler>();
  private ticketListeners = new Set<() => void>();
  private connection?: SupportEventConnection;
  private retry?: ReturnType<typeof setTimeout>;
  private poller?: ReturnType<typeof setInterval>;
  private unsubscribe?: () => void;
  private run = 0;
  private attempt = 0;
  private authRetried = false;
  private refreshing = false;
  private epoch: number;

  constructor(
    private readonly client: RealtimeClient,
    private readonly connector: SupportEventConnector,
    private readonly timing: SupportRealtimeTiming = defaultRealtimeTiming,
  ) {
    this.epoch = client.generation;
  }

  attach(handler: SupportRealtimeHandler) {
    this.handlers.add(handler);
    if (this.handlers.size === 1) {
      this.unsubscribe ??= this.client.subscribe(() => this.observe());
      this.observe();
    }
    return () => {
      if (this.handlers.delete(handler) && !this.handlers.size) this.stop();
    };
  }

  onTicketsChanged(listener: () => void) {
    this.ticketListeners.add(listener);
    return () => {
      this.ticketListeners.delete(listener);
    };
  }

  private observe() {
    if (this.epoch !== this.client.generation) {
      this.epoch = this.client.generation;
      this.cursor = undefined;
      this.attempt = 0;
      this.authRetried = false;
      this.disconnect();
      this.stopPolling();
      if (this.handlers.size) this.connect();
      return;
    }
    if (
      this.handlers.size &&
      !this.connection &&
      !this.retry &&
      !this.refreshing &&
      this.client.currentSession
    )
      this.connect();
  }

  private connect() {
    this.disconnect();
    const token = this.client.currentSession?.access_token;
    if (!this.handlers.size || !token) {
      this.stopPolling();
      return;
    }
    const run = this.run,
      parser = new SupportEventParser(),
      live = () => run === this.run;
    try {
      const connection = this.connector(
        {
          url: `${this.client.apiOrigin}/support/native/v1/events`,
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${token}`,
            ...(this.cursor ? { "Last-Event-ID": this.cursor } : {}),
          },
        },
        {
          open: (status) => {
            if (live()) this.opened(status);
          },
          chunk: (text) => {
            for (const frame of parser.feed(text)) {
              if (!live()) return;
              this.frame(frame);
            }
          },
          close: () => {
            if (live()) this.failed();
          },
        },
      );
      if (live()) this.connection = connection;
      else connection.close();
    } catch {
      if (live()) this.failed();
    }
  }

  private opened(status: number) {
    if (status >= 200 && status < 300) {
      this.connected = true;
      this.attempt = 0;
      this.authRetried = false;
      this.stopPolling();
    } else if (status === 401 || status === 403) void this.revoked();
    else if (status === 409) this.resync();
    else this.failed();
  }

  private frame(frame: SupportEventFrame) {
    const action = classifySupportEvent(frame);
    if (frame.id !== undefined && action.kind !== "resync")
      this.cursor = frame.id;
    switch (action.kind) {
      case "reconnect":
        return this.connect();
      case "resync":
        return this.resync();
      case "revoked":
        return void this.revoked();
      case "tickets":
        return this.ticketsChanged();
      case "messages":
      case "conversation":
      case "case":
      case "call":
        return this.dispatch(action);
    }
  }

  private resync() {
    this.cursor = undefined;
    this.dispatch({ kind: "resync" });
    this.ticketsChanged();
    this.connect();
  }

  private async revoked() {
    this.disconnect();
    if (this.authRetried) return this.failed();
    this.authRetried = true;
    const epoch = this.client.generation;
    let refreshed = false;
    this.refreshing = true;
    try {
      await this.client.refresh();
      refreshed = true;
    } catch {
      this.authRetried = false;
    } finally {
      this.refreshing = false;
    }
    if (
      epoch !== this.client.generation ||
      !this.handlers.size ||
      !this.client.currentSession
    )
      return;
    if (refreshed) this.connect();
    else this.failed();
  }

  private failed() {
    this.disconnect();
    if (!this.handlers.size) return;
    this.poller ??= setInterval(() => {
      for (const handler of [...this.handlers]) handler.poll();
    }, this.timing.fallbackMs);
    const delay =
      Math.min(this.timing.capMs, this.timing.baseMs * 2 ** this.attempt++) *
      (0.5 + 0.5 * this.timing.random());
    this.retry = setTimeout(() => {
      this.retry = undefined;
      this.connect();
    }, delay);
  }

  private dispatch(action: SupportEventAction) {
    for (const handler of [...this.handlers]) {
      try {
        handler.event(action);
      } catch {
        continue;
      }
    }
  }

  private ticketsChanged() {
    this.ticketsRevision++;
    for (const listener of [...this.ticketListeners]) listener();
  }

  private disconnect() {
    this.run++;
    this.connected = false;
    clearTimeout(this.retry);
    this.retry = undefined;
    const connection = this.connection;
    this.connection = undefined;
    connection?.close();
  }

  private stopPolling() {
    clearInterval(this.poller);
    this.poller = undefined;
  }

  private stop() {
    this.disconnect();
    this.stopPolling();
    this.attempt = 0;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }
}
