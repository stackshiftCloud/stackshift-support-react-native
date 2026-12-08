import { StackshiftSupportClient } from "../src/client";
import type { SupportClientOptions } from "../src/transport";
export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
export const conversation = (id = "a", state = "open") => ({
  id,
  state,
  created_at: "2026-10-09T10:00:00Z",
  last_activity_at: "2026-10-09T10:00:00Z",
  unread_count: 1,
  last_message_preview: "Hello",
  last_message_author_type: "staff",
});
export const message = (sequence = 1, body = "Hello") => ({
  id: `m${sequence}`,
  conversation_id: "a",
  sequence,
  body,
  author_type: "staff",
  created_at: "2026-10-09T10:00:00Z",
  attachments: [],
});
export function client(
  handler: (url: URL, options: RequestInit) => Promise<Response>,
  timeout = 30000,
  options?: SupportClientOptions,
) {
  const result = new StackshiftSupportClient(
    "https://api.example.test",
    "pk",
    (async (url, options) =>
      handler(new URL(String(url)), options!)) as typeof fetch,
    timeout,
    options,
  );
  result.restore({ access_token: "access", refresh_token: "refresh" });
  return result;
}
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
