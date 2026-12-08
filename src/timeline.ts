import type {
  SupportConversationRecord,
  SupportHandover,
  SupportMessage,
} from "./models";
export type SupportTimelineEntry =
  | { key: string; kind: "day"; date: Date }
  | { key: string; kind: "handover"; handover: SupportHandover }
  | { key: string; kind: "identity" }
  | {
      key: string;
      kind: "message";
      message: SupportMessage;
      first: boolean;
      last: boolean;
      actions: boolean;
    };
const time = (value?: string) => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isNaN(parsed) ? undefined : new Date(parsed);
};
export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
export const isSystemLine = (message: SupportMessage) =>
  message.author_type === "system" &&
  (!message.ai_generated || Boolean(message.system_event));
export const isAIReply = (message: SupportMessage) =>
  Boolean(message.ai_generated) &&
  message.author_type !== "contact" &&
  !isSystemLine(message);
export function grouped(first: SupportMessage, second: SupportMessage) {
  const start = time(first.created_at),
    end = time(second.created_at);
  return Boolean(
    start &&
    end &&
    first.author_type === second.author_type &&
    !isSystemLine(first) &&
    Boolean(first.ai_generated) === Boolean(second.ai_generated) &&
    first.author_id === second.author_id &&
    end.getTime() - start.getTime() <= 300_000 &&
    sameDay(start, end),
  );
}
export function needsIdentity(
  conversation: SupportConversationRecord | undefined,
  messages: readonly SupportMessage[],
) {
  return Boolean(
    conversation?.handover ||
    conversation?.ai_state === "waiting_for_person" ||
    conversation?.ai_state === "person_joined" ||
    messages.some(
      (message) => message.author_type === "staff" && !message.ai_generated,
    ),
  );
}
export function showsAnswerActions(
  conversation: SupportConversationRecord | undefined,
  messages: readonly SupportMessage[],
  composerEmpty: boolean,
) {
  const last = messages.at(-1);
  return Boolean(
    composerEmpty &&
    last &&
    isAIReply(last) &&
    !last.redacted_at &&
    !conversation?.handover &&
    conversation?.ai_state !== "waiting_for_person" &&
    conversation?.ai_state !== "person_joined" &&
    conversation?.state !== "resolved",
  );
}
export function supportTimeline(
  conversation: SupportConversationRecord | undefined,
  messages: readonly SupportMessage[],
  options: { identity: boolean; actions: boolean },
): SupportTimelineEntry[] {
  const handover = conversation?.handover ?? undefined,
    handoverAt = time(handover?.handed_over_at);
  const entries: SupportTimelineEntry[] = [];
  let placedHandover = false,
    placedIdentity = false;
  const placeHandover = () => {
    if (!handover || placedHandover) return;
    placedHandover = true;
    entries.push({ key: "handover", kind: "handover", handover });
    if (options.identity) {
      placedIdentity = true;
      entries.push({ key: "identity", kind: "identity" });
    }
  };
  messages.forEach((message, index) => {
    const previous = messages[index - 1],
      next = messages[index + 1],
      date = time(message.created_at);
    if (date) {
      const previousDate = time(previous?.created_at);
      if (!previousDate || !sameDay(previousDate, date))
        entries.push({ key: `day-${message.id}`, kind: "day", date });
      if (handoverAt && date > handoverAt) placeHandover();
    }
    entries.push({
      key: message.id,
      kind: "message",
      message,
      first: !previous || !grouped(previous, message),
      last: !next || !grouped(message, next),
      actions: options.actions && !next,
    });
  });
  placeHandover();
  if (options.identity && !placedIdentity)
    entries.push({ key: "identity", kind: "identity" });
  return entries;
}
