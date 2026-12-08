import type { SupportMediaJoin } from "./call-media";

export type SupportCallAvailability = {
  enabled: boolean;
  state: string;
  answered_by: string;
  hours_label: string | null;
  open_until_label: string | null;
  retry_after_seconds: number | null;
  recording: { enabled: boolean; retention_days: number };
  screen_share_allowed: boolean;
  callback: { asap: boolean; slots: boolean };
  ring_seconds: number;
};
export type SupportCallParticipant = {
  id: string;
  kind: string;
  display_name: string;
  avatar_url: string | null;
  left_at: string | null;
};
export type SupportCallCounter = {
  attempt: number;
  max_attempts: number;
  deadline_at?: string | null;
  reason?: string | null;
};
export type SupportCallSummary = { status: string; bullets: string[] };
export type SupportCall = {
  id: string;
  conversation_id: string;
  state: string;
  answered_by: string;
  participants: SupportCallParticipant[];
  started_at: string | null;
  connected_at: string | null;
  ended_at: string | null;
  ended_reason: string | null;
  duration_seconds: number;
  recording: { active: boolean; retention_days: number };
  screen_share: { allowed: boolean; active: boolean };
  ring: SupportCallCounter | null;
  reconnect: SupportCallCounter | null;
  callback_offered: boolean;
  summary: SupportCallSummary | null;
  transcript_available: boolean;
};
export type SupportCallSegment = {
  id: string;
  call_id: string;
  speaker: { kind: string; participant_id: string | null; display_name: string };
  text: string;
  final: boolean;
  started_ms: number;
  activity: { label: string } | null;
};
export type SupportCallback = {
  id: string;
  conversation_id: string;
  kind: string;
  scheduled_for: string | null;
  queue_position: number | null;
  state: string;
  reminder_email: boolean;
};
export type SupportCallbackSlot = { starts_at: string; label: string };
export type SupportCallbackSlots = {
  timezone: string | null;
  slots: SupportCallbackSlot[];
  queue_position: number | null;
};
export type SupportCallJoin = { call: SupportCall; media: SupportMediaJoin };

type Raw = Record<string, unknown>;
const raw = (value: unknown): Raw =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
const text = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback;
const optionalText = (value: unknown) => (typeof value === "string" ? value : null);
const count = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : fallback;
const optionalCount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null;
const flag = (value: unknown) => value === true;
const counter = (value: unknown): SupportCallCounter | null => {
  const source = raw(value);
  return typeof source.attempt === "number"
    ? {
        attempt: count(source.attempt),
        max_attempts: count(source.max_attempts),
        deadline_at: optionalText(source.deadline_at),
        reason: optionalText(source.reason),
      }
    : null;
};
export function decodeSummary(value: unknown): SupportCallSummary | null {
  if (!value || typeof value !== "object") return null;
  const source = raw(value);
  return {
    status: text(source.status, "none"),
    bullets: Array.isArray(source.bullets)
      ? source.bullets.filter((item): item is string => typeof item === "string")
      : [],
  };
}
export function decodeAvailability(value: unknown): SupportCallAvailability {
  const source = raw(value),
    recording = raw(source.recording),
    callback = raw(source.callback);
  return {
    enabled: flag(source.enabled),
    state: text(source.state, "paused"),
    answered_by: text(source.answered_by, "team"),
    hours_label: optionalText(source.hours_label),
    open_until_label: optionalText(source.open_until_label),
    retry_after_seconds: optionalCount(source.retry_after_seconds),
    recording: {
      enabled: flag(recording.enabled),
      retention_days: count(recording.retention_days),
    },
    screen_share_allowed: flag(source.screen_share_allowed),
    callback: { asap: flag(callback.asap), slots: flag(callback.slots) },
    ring_seconds: count(source.ring_seconds, 45),
  };
}
export function decodeCall(value: unknown): SupportCall | null {
  const source = raw(value);
  if (typeof source.id !== "string" || typeof source.conversation_id !== "string")
    return null;
  const recording = raw(source.recording),
    share = raw(source.screen_share);
  return {
    id: source.id,
    conversation_id: source.conversation_id,
    state: text(source.state, "connecting"),
    answered_by: text(source.answered_by, "team"),
    participants: (Array.isArray(source.participants) ? source.participants : [])
      .map(raw)
      .filter((item) => typeof item.id === "string")
      .map((item) => ({
        id: item.id as string,
        kind: text(item.kind),
        display_name: text(item.display_name),
        avatar_url: optionalText(item.avatar_url),
        left_at: optionalText(item.left_at),
      })),
    started_at: optionalText(source.started_at),
    connected_at: optionalText(source.connected_at),
    ended_at: optionalText(source.ended_at),
    ended_reason: optionalText(source.ended_reason),
    duration_seconds: count(source.duration_seconds),
    recording: {
      active: flag(recording.active),
      retention_days: count(recording.retention_days),
    },
    screen_share: { allowed: flag(share.allowed), active: flag(share.active) },
    ring: counter(source.ring),
    reconnect: counter(source.reconnect),
    callback_offered: flag(source.callback_offered),
    summary: decodeSummary(source.summary),
    transcript_available: flag(source.transcript_available),
  };
}
export function decodeSegment(value: unknown): SupportCallSegment | null {
  const source = raw(value),
    speaker = raw(source.speaker),
    activity = raw(source.activity);
  if (typeof source.id !== "string" || typeof source.call_id !== "string") return null;
  return {
    id: source.id,
    call_id: source.call_id,
    speaker: {
      kind: text(speaker.kind, "system"),
      participant_id: optionalText(speaker.participant_id),
      display_name: text(speaker.display_name),
    },
    text: text(source.text),
    final: flag(source.final),
    started_ms: count(source.started_ms),
    activity: typeof activity.label === "string" ? { label: activity.label } : null,
  };
}
export function decodeCallback(value: unknown): SupportCallback | null {
  const source = raw(value);
  if (typeof source.id !== "string" || typeof source.conversation_id !== "string")
    return null;
  return {
    id: source.id,
    conversation_id: source.conversation_id,
    kind: text(source.kind, "asap"),
    scheduled_for: optionalText(source.scheduled_for),
    queue_position: optionalCount(source.queue_position),
    state: text(source.state, "waiting"),
    reminder_email: flag(source.reminder_email),
  };
}
export function decodeSlots(value: unknown): SupportCallbackSlots {
  const source = raw(value);
  return {
    timezone: optionalText(source.timezone),
    slots: (Array.isArray(source.slots) ? source.slots : [])
      .map(raw)
      .filter((slot) => typeof slot.starts_at === "string")
      .map((slot) => ({ starts_at: slot.starts_at as string, label: text(slot.label) })),
    queue_position: optionalCount(source.queue_position),
  };
}
export function decodeJoin(value: unknown): SupportCallJoin {
  const source = raw(value),
    media = raw(source.media),
    call = decodeCall(source.call);
  if (!call || typeof media.provider !== "string")
    throw new Error("Invalid call join response");
  return {
    call,
    media: {
      provider: media.provider,
      expires_at: text(media.expires_at),
      payload: media.payload ?? {},
    },
  };
}
export const callIsLive = (call: SupportCall | null | undefined) =>
  Boolean(call && call.state !== "ended");
export const callbackWaiting = (callback: SupportCallback | null | undefined) =>
  callback?.state === "waiting" || callback?.state === "ringing";
const present = (call: SupportCall | null | undefined, kind: string) =>
  [...(call?.participants ?? [])].reverse().find((item) => item.kind === kind && !item.left_at);
export const callStaff = (call: SupportCall | null | undefined) => present(call, "staff");
export const callAI = (call: SupportCall | null | undefined) => present(call, "ai");
