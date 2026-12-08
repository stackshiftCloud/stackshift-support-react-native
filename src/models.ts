export type SupportSession = {
  access_token: string;
  refresh_token: string;
  session_id?: string;
  access_expires_at?: string;
  refresh_expires_at?: string;
  absolute_expires_at?: string;
  identified?: boolean;
  subject?: string;
};
export type SupportConversationRecord = {
  id: string;
  state: "open" | "pending" | "snoozed" | "resolved";
  created_at: string;
  last_activity_at: string;
  title?: string | null;
  ai_state?: SupportAIState | null;
  handover?: SupportHandover | null;
  staff_read_sequence?: number;
};
export type SupportAIState = "answering" | "waiting_for_person" | "person_joined";
export type SupportAICheck = { label: string; detail: string };
export type SupportHandover = {
  handed_over_at: string;
  checks?: SupportAICheck[];
  expected_wait_label?: string | null;
};
export type SupportConversation = SupportConversationRecord & {
  unread_count: number;
  last_message_preview: string | null;
  last_message_author_type: "contact" | "staff" | "system" | null;
  last_message_ai_generated?: boolean | null;
  last_message_author_name?: string | null;
};
export type SupportAttachment = {
  id: string;
  filename: string;
  state: string;
  byte_size: number;
  declared_content_type: string;
  detected_content_type?: string | null;
};
export type SupportMessage = {
  id: string;
  conversation_id: string;
  sequence: number;
  body?: string | null;
  created_at: string;
  author_type: "contact" | "staff" | "system";
  author_id?: string;
  ai_generated?: boolean;
  system_event?: "agent_joined" | "inactivity_reminder" | "inactivity_closed" | string;
  redacted_at?: string;
  attachments?: SupportAttachment[];
  author_name?: string | null;
  ai_checks?: SupportAICheck[];
};
export type ConversationPage = {
  items: SupportConversation[];
  next_cursor: string | null;
  total_unread_count: number;
};
export type MessagePage = {
  items: SupportMessage[];
  previous_sequence: number | null;
  next_sequence: number | null;
};
export type AttachmentReservation = {
  id: string;
  state: string;
  expires_at: string;
  upload: { url: string; method: "PUT"; headers: Record<string, string[]> };
};
export type SendIntent = Readonly<{
  key: string;
  body: string;
  attachmentIds: readonly string[];
}>;
export type SupportDraft = {
  body: string;
  attachments: SupportAttachment[];
  intent?: SendIntent;
  sending: boolean;
  error?: unknown;
};
export const emptyDraft = (): SupportDraft => ({
  body: "",
  attachments: [],
  sending: false,
});
let intentSequence = 0;
export const intentKey = () =>
  `${Date.now().toString(36)}-${++intentSequence}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
export function freezeIntent(draft: SupportDraft): SendIntent {
  return Object.freeze({
    key: intentKey(),
    body: draft.body,
    attachmentIds: Object.freeze(draft.attachments.map((file) => file.id)),
  });
}
export function utf8Size(value: string) {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return bytes;
}
export type SupportVisitorProfile = {
  display_name: string | null;
  email: string | null;
  email_verified: boolean;
  identified: boolean;
};
export class SupportRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code = "request_failed",
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(code);
  }
  get definitive() {
    return [400, 404, 413, 422].includes(this.status);
  }
}
export class SupportSessionChanged extends Error {
  constructor() {
    super("Support identity changed");
  }
}
export function isOfflineError(error: unknown) {
  return (
    error !== undefined &&
    error !== null &&
    !(error instanceof SupportRequestError) &&
    !(error instanceof SupportSessionChanged)
  );
}
