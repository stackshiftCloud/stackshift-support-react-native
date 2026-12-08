import {
  formatSupportText,
  supportCopy,
  supportDateLocale,
  type SupportLanguage,
} from "./copy";
import type { SupportData } from "./support-data";
import { sameDay } from "./timeline";
export function clockTime(value: string | Date, language: SupportLanguage) {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString(supportDateLocale(language), {
        hour: "2-digit",
        minute: "2-digit",
      });
}
export function dayLabel(
  date: Date,
  language: SupportLanguage,
  now = new Date(),
) {
  const t = supportCopy(language),
    yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, now)) return t("today");
  if (sameDay(date, yesterday)) return t("yesterday");
  return date.toLocaleDateString(supportDateLocale(language), {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
export function listTime(
  value: string,
  language: SupportLanguage,
  now = new Date(),
) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return supportCopy(language)("now");
  if (minutes < 60)
    return formatSupportText(supportCopy(language)("minutesAgo"), { count: minutes });
  if (sameDay(date, now)) return clockTime(date, language);
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (days < 6 && days > 1)
    return date.toLocaleDateString(supportDateLocale(language), {
      weekday: "short",
    });
  return dayLabel(date, language, now);
}
export function continueConversation<T extends { state: string }>(
  conversations: readonly T[],
) {
  return conversations.find(
    (item) => item.state !== "resolved" && item.state !== "closed",
  );
}
export function continueStatus(
  conversation: { state: string; ai_state?: string | null },
  replyMinutes: number | null | undefined,
  language: SupportLanguage,
): { text: string; tone: "warning" | "muted" } | undefined {
  const t = supportCopy(language);
  if (conversation.state === "resolved")
    return { text: t("stateResolved"), tone: "muted" };
  if (conversation.ai_state === "waiting_for_person")
    return {
      text:
        replyMinutes != null
          ? `${t("waitingForTeam")} · ${formatSupportText(t("aboutMinutes"), { count: replyMinutes })}`
          : t("waitingForTeam"),
      tone: "warning",
    };
  if (conversation.ai_state === "answering")
    return { text: t("answeredByAI"), tone: "muted" };
  return undefined;
}
export function presenceLine(
  data: SupportData | undefined,
  language: SupportLanguage,
  centred = false,
) {
  const t = supportCopy(language),
    team = data?.availability?.team,
    minutes = team?.reply_minutes;
  if (centred)
    return minutes != null
      ? formatSupportText(t("teamInAboutTitle"), { count: minutes })
      : (team?.reply_time_label ?? "");
  return [
    data?.availability?.ai?.answers_now ? t("aiAnswersNow") : undefined,
    minutes != null
      ? formatSupportText(t("teamInAbout"), { count: minutes })
      : (team?.reply_time_label ?? undefined),
  ]
    .filter(Boolean)
    .join(" · ");
}
