export type SupportEventFrame = { id?: string; event?: string; data: string };

export type SupportEventAction =
  | { kind: "cursor" }
  | { kind: "reconnect" }
  | { kind: "resync" }
  | { kind: "revoked" }
  | { kind: "messages"; conversationId: string; redacted: boolean }
  | { kind: "conversation"; conversationId: string }
  | { kind: "case"; conversationId: string }
  | { kind: "tickets" }
  | { kind: "call"; event: string; payload: unknown }
  | { kind: "ignored" };

export const supportCallEvents: ReadonlySet<string> = new Set([
  "call.updated",
  "call.moved",
  "call.ended",
  "call.summary",
  "callback.updated",
  "call.transcript",
  "call.silence_warning",
]);

export class SupportEventParser {
  private buffer = "";
  private id?: string;
  private event?: string;
  private data: string[] = [];
  private fields = false;

  feed(chunk: string) {
    const frames: SupportEventFrame[] = [];
    this.buffer += chunk;
    let start = 0;
    for (let index = 0; index < this.buffer.length; index++) {
      const character = this.buffer[index];
      if (character !== "\n" && character !== "\r") continue;
      if (
        character === "\r" &&
        index + 1 === this.buffer.length
      )
        break;
      const line = this.buffer.slice(start, index);
      if (character === "\r" && this.buffer[index + 1] === "\n") index++;
      start = index + 1;
      const frame = this.line(line);
      if (frame) frames.push(frame);
    }
    this.buffer = this.buffer.slice(start);
    return frames;
  }

  private line(line: string): SupportEventFrame | undefined {
    if (!line) return this.dispatch();
    if (line.startsWith(":")) return undefined;
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "id") this.id = value;
    else if (field === "event") this.event = value;
    else if (field === "data") this.data.push(value);
    else return undefined;
    this.fields = true;
    return undefined;
  }

  private dispatch() {
    const frame = this.fields
      ? {
          ...(this.id !== undefined ? { id: this.id } : {}),
          ...(this.event !== undefined ? { event: this.event } : {}),
          data: this.data.join("\n"),
        }
      : undefined;
    this.id = this.event = undefined;
    this.data = [];
    this.fields = false;
    return frame;
  }
}

type EventRecord = {
  event_type?: unknown;
  resource_type?: unknown;
  resource_id?: unknown;
  payload?: { conversation_id?: unknown } | null;
};

export function classifySupportEvent(
  frame: SupportEventFrame,
): SupportEventAction {
  switch (frame.event) {
    case "ready":
    case "watermark":
      return { kind: "cursor" };
    case "reconnect":
      return { kind: "reconnect" };
    case "resync_required":
      return { kind: "resync" };
    case "access_revoked":
      return { kind: "revoked" };
  }
  let record: EventRecord;
  try {
    record = JSON.parse(frame.data) as EventRecord;
  } catch {
    return { kind: "ignored" };
  }
  if (!record || typeof record !== "object") return { kind: "ignored" };
  const type = typeof record.event_type === "string" ? record.event_type : "";
  const callEvent = type || frame.event || "";
  if (supportCallEvents.has(callEvent))
    return {
      kind: "call",
      event: callEvent,
      payload: type && record.payload ? record.payload : record,
    };
  const conversationId = record.payload?.conversation_id;
  const scoped = typeof conversationId === "string" && conversationId;
  if (record.resource_type === "message")
    return scoped
      ? {
          kind: "messages",
          conversationId,
          redacted: type === "message.redacted",
        }
      : { kind: "ignored" };
  if (record.resource_type === "case" || type.startsWith("case."))
    return scoped ? { kind: "case", conversationId } : { kind: "ignored" };
  if (record.resource_type === "conversation")
    return typeof record.resource_id === "string" && record.resource_id
      ? { kind: "conversation", conversationId: record.resource_id }
      : { kind: "ignored" };
  if (
    record.resource_type === "ticket" ||
    record.resource_type === "ticket_update" ||
    type.startsWith("ticket.")
  )
    return { kind: "tickets" };
  return { kind: "ignored" };
}
