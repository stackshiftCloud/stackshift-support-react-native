import {
  SupportRequestError,
  SupportSessionChanged,
  type SupportSession,
  type SupportDraft,
} from "./models";
import type { SupportEventConnector } from "./event-connector";
import type { SupportRealtimeTiming } from "./realtime";
import {
  SupportKeychainSessionStorage,
  type SupportSessionStorage,
} from "./session-storage";
import {
  assertionSubject,
  SessionVault,
  sessionStorageKey,
} from "./session-vault";
export type SupportClientOptions = {
  sessionStorage?: SupportSessionStorage;
  deepLinkScheme?: string;
  eventConnector?: SupportEventConnector;
  realtimeTiming?: Partial<SupportRealtimeTiming>;
};
export type RequestOptions = {
  signal?: AbortSignal;
  authenticated?: boolean;
  idempotencyKey?: string;
  revision?: number;
};
export class SupportTransport {
  private session?: SupportSession;
  private managed = false;
  private readonly vault: SessionVault;
  private refreshing?: Promise<SupportSession>;
  private epoch = 0;
  private revision = 0;
  private requests = new Set<AbortController>();
  private listeners = new Set<() => void>();
  readonly drafts = new Map<string, SupportDraft>();
  readonly apiOrigin: string;
  constructor(
    apiOrigin: string,
    readonly publishableKey: string,
    private readonly transport: typeof fetch = fetch,
    readonly timeoutMs = 30_000,
    protected readonly options: SupportClientOptions = {},
  ) {
    const url = validateURL(apiOrigin);
    if (url.search || url.hash || !["", "/"].includes(url.pathname))
      throw new Error("apiOrigin must be an origin");
    this.apiOrigin = url.origin;
    this.vault = new SessionVault(
      options.sessionStorage ?? new SupportKeychainSessionStorage(),
      sessionStorageKey(this.apiOrigin, publishableKey),
    );
  }
  get generation() {
    return this.epoch;
  }
  get isAuthenticated() {
    return Boolean(this.session);
  }
  get currentSession() {
    return this.session ? { ...this.session } : undefined;
  }
  snapshot = () => this.revision;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  changed = () => {
    this.revision++;
    for (const listener of this.listeners) listener();
  };
  assertGeneration(epoch: number) {
    if (epoch !== this.epoch) throw new SupportSessionChanged();
  }
  restore(session: SupportSession) {
    this.reset();
    void this.vault.clear();
    this.install(session, false);
  }
  async restoreStoredSession() {
    const epoch = this.epoch,
      stored = await this.vault.read();
    this.assertGeneration(epoch);
    if (!stored) return undefined;
    this.reset();
    this.install(stored, true);
    return { ...stored };
  }
  destroy() {
    this.reset();
    void this.vault.clear();
  }
  private install(session: SupportSession, managed: boolean) {
    this.session = { ...session };
    this.managed = managed;
    this.changed();
  }
  private reset() {
    this.epoch++;
    this.session = undefined;
    this.refreshing = undefined;
    this.drafts.clear();
    for (const request of this.requests) request.abort();
    this.changed();
  }
  refreshConversations() {
    this.changed();
  }
  startAnonymous() {
    return this.start("anonymous", {});
  }
  identify(assertion: string) {
    return this.start("identified", { assertion }, assertionSubject(assertion));
  }
  private async start(kind: string, body: object, subject?: string) {
    this.reset();
    const epoch = this.epoch,
      identified = kind === "identified";
    const stored = await this.vault.read();
    this.assertGeneration(epoch);
    if (
      stored &&
      stored.identified === identified &&
      (!identified || (subject !== undefined && stored.subject === subject))
    ) {
      this.install(stored, true);
      return { ...stored };
    }
    const created = await this.request<SupportSession>(
      "POST",
      `/sessions/${kind}`,
      { ...body, publishable_key: this.publishableKey, ...deviceTimezone() },
      { authenticated: false },
    );
    this.assertGeneration(epoch);
    const session = { ...created, identified, subject };
    await this.vault.write(session, () => epoch === this.epoch);
    this.assertGeneration(epoch);
    this.install(session, true);
    return { ...session };
  }
  async logout() {
    const token = this.session?.access_token;
    this.destroy();
    if (!token) return;
    await this.perform(
      "POST",
      "/sessions/logout",
      {},
      { authenticated: false, tokenOverride: token },
      async () => undefined,
    );
  }

  refresh(): Promise<SupportSession> {
    if (this.refreshing) return this.refreshing;
    if (!this.session) return Promise.reject(new SupportRequestError(401));
    const epoch = this.epoch,
      previous = this.session,
      managed = this.managed;
    const operation = this.request<SupportSession>(
      "POST",
      "/sessions/refresh",
      { refresh_token: previous.refresh_token, ...deviceTimezone() },
      { authenticated: false },
    )
      .then(async (rotated) => {
        this.assertGeneration(epoch);
        const session = {
          ...previous,
          ...rotated,
          identified: previous.identified,
          subject: previous.subject,
        };
        if (managed)
          await this.vault.write(session, () => epoch === this.epoch);
        this.assertGeneration(epoch);
        this.session = session;
        this.changed();
        return { ...session };
      })
      .catch((error) => {
        if (
          epoch === this.epoch &&
          error instanceof SupportRequestError &&
          [400, 401, 403].includes(error.status)
        )
          this.destroy();
        throw error;
      })
      .finally(() => {
        if (this.refreshing === operation) this.refreshing = undefined;
      });
    this.refreshing = operation;
    return operation;
  }
  async mediaHeaders(): Promise<Record<string, string>> {
    const expiry = Date.parse(this.session?.access_expires_at ?? "");
    if (this.session && Number.isFinite(expiry) && expiry - Date.now() < 30_000)
      await this.refresh().catch(() => undefined);
    const token = this.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }
  request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    return this.perform(method, path, body, options, async (response) => {
      const text = await response.text();
      return (text ? JSON.parse(text) : undefined) as T;
    });
  }
  protected binary(path: string, signal?: AbortSignal) {
    return this.perform("GET", path, undefined, { signal }, (response) =>
      response.arrayBuffer(),
    );
  }
  private async perform<T>(
    method: string,
    path: string,
    body: unknown,
    options: RequestOptions & { tokenOverride?: string },
    decode: (response: Response) => Promise<T>,
  ): Promise<T> {
    const epoch = this.epoch,
      serialized = body === undefined ? undefined : JSON.stringify(body);
    const authenticated = options.authenticated !== false;
    for (let attempt = 0; attempt < 2; attempt++) {
      this.assertGeneration(epoch);
      if (options.signal?.aborted) throw new Error("Request cancelled");
      const token = authenticated
        ? this.session?.access_token
        : options.tokenOverride;
      if (authenticated && !token) throw new SupportRequestError(401);
      const controller = new AbortController();
      this.requests.add(controller);
      const abort = () => controller.abort();
      options.signal?.addEventListener("abort", abort, { once: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const operation = (async () => {
          const response = await this.transport(
            `${this.apiOrigin}/support/native/v1${path}`,
            {
              method,
              body: serialized,
              credentials: "omit",
              redirect: "error",
              signal: controller.signal,
              headers: {
                Accept: "application/json",
                ...(serialized !== undefined
                  ? { "Content-Type": "application/json" }
                  : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(options.revision
                  ? { "If-Match": String(options.revision) }
                  : {}),
                ...(options.idempotencyKey
                  ? { "Idempotency-Key": options.idempotencyKey }
                  : {}),
              },
            },
          );
          this.assertGeneration(epoch);
          if (!response.ok) {
            let code = "request_failed",
              details: Record<string, unknown> = {};
            try {
              const error = (await response.json()) as {
                error?: { code?: string; details?: Record<string, unknown> };
              };
              code = error.error?.code ?? code;
              if (error.error?.details && typeof error.error.details === "object")
                details = error.error.details;
            } catch {
              /* preserve HTTP status */
            }
            throw new SupportRequestError(response.status, code, details);
          }
          const result = await decode(response);
          this.assertGeneration(epoch);
          return result;
        })();
        return await Promise.race([
          operation,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              controller.abort();
              reject(new Error("Support request timed out"));
            }, this.timeoutMs);
          }),
        ]);
      } catch (error) {
        this.assertGeneration(epoch);
        if (
          error instanceof SupportRequestError &&
          error.status === 401 &&
          authenticated
        ) {
          if (attempt === 0) {
            if (this.session?.access_token === token) await this.refresh();
            continue;
          }
          this.destroy();
        }
        throw error;
      } finally {
        clearTimeout(timer);
        this.requests.delete(controller);
        options.signal?.removeEventListener("abort", abort);
      }
    }
    throw new SupportRequestError(401);
  }
}
export function validateURL(value: string) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ))
  ) {
    throw new Error("HTTPS is required outside loopback development");
  }
  return url;
}

export function deviceTimezone(): { timezone?: string } {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone ? { timezone } : {};
  } catch {
    return {};
  }
}
