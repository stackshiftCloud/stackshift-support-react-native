import { toByteArray } from "base64-js";
import type { SupportSession } from "./models";
import type { SupportSessionStorage } from "./session-storage";

export const sessionStorageKey = (apiOrigin: string, publishableKey: string) =>
  `stackshift.support.session:${apiOrigin}:${publishableKey}`;

export function parseInstant(value: unknown) {
  if (typeof value !== "string") return NaN;
  const normalized = value.replace(
    /(\.\d{1,9})(?=Z|[+-]\d{2}:?\d{2}$)/i,
    (fraction) => fraction.slice(0, 4).padEnd(4, "0"),
  );
  return Date.parse(normalized);
}

export function assertionSubject(assertion: string) {
  try {
    const segment = assertion.split(".")[1];
    if (!segment) return undefined;
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const bytes = Array.from(toByteArray(padded), (byte) =>
      `%${byte.toString(16).padStart(2, "0")}`,
    );
    const claims = JSON.parse(decodeURIComponent(bytes.join("")));
    return typeof claims?.sub === "string" && claims.sub ? claims.sub : undefined;
  } catch {
    return undefined;
  }
}

function encode(session: SupportSession) {
  return JSON.stringify({
    session_id: session.session_id,
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    access_expires_at: session.access_expires_at,
    absolute_expires_at: session.absolute_expires_at,
    identified: session.identified === true,
    subject: session.subject,
  });
}

function decode(value: string): SupportSession | undefined {
  try {
    const stored = JSON.parse(value) as Record<string, unknown>;
    if (
      typeof stored.access_token !== "string" ||
      typeof stored.refresh_token !== "string" ||
      !(parseInstant(stored.absolute_expires_at) > Date.now())
    )
      return undefined;
    const text = (field: string) =>
      typeof stored[field] === "string" ? (stored[field] as string) : undefined;
    return {
      access_token: stored.access_token,
      refresh_token: stored.refresh_token,
      session_id: text("session_id"),
      access_expires_at: text("access_expires_at"),
      absolute_expires_at: text("absolute_expires_at"),
      identified: stored.identified === true,
      subject: text("subject"),
    };
  } catch {
    return undefined;
  }
}

export class SessionVault {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly storage: SupportSessionStorage,
    private readonly key: string,
  ) {}
  private enqueue<T>(operation: () => Promise<T> | T, fallback: T) {
    const result = this.queue.then(operation).catch(() => fallback);
    this.queue = result;
    return result;
  }
  read() {
    return this.enqueue(async () => {
      const value = await this.storage.read(this.key);
      if (value === undefined || value === null) return undefined;
      const session = decode(value);
      if (!session) await this.storage.delete(this.key);
      return session;
    }, undefined);
  }
  write(session: SupportSession, current: () => boolean = () => true) {
    return this.enqueue(async () => {
      if (current()) await this.storage.write(this.key, encode(session));
    }, undefined);
  }
  clear() {
    return this.enqueue(() => this.storage.delete(this.key), undefined);
  }
}
