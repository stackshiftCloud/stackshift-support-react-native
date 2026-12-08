import type { SupportLanguage } from "./copy";
export type SupportMessengerConfig = {
  primary_color?: string;
  theme?: string;
  logo_url?: string;
  logo_asset_path?: string;
  greeting?: string;
  greetings?: Record<string, string>;
  locale?: string;
  quick_questions?: Record<string, string[]>;
  launcher_labels?: Record<string, string>;
};
export type SupportBootstrap = {
  brand_name: string;
  messenger: SupportMessengerConfig;
  show_attribution: boolean;
  calls: { enabled: boolean };
};
export type SupportTeamMember = {
  display_name: string;
  avatar_url: string | null;
};
export type SupportAvailability = {
  open?: boolean;
  away_message?: string;
  expected_response?: string;
  team?: {
    members?: SupportTeamMember[];
    reply_time_label?: string | null;
    reply_minutes?: number | null;
  };
  ai?: { answers_now?: boolean };
};
export type SupportKnowledgeResult = {
  article_id: string;
  locale: string;
  slug: string;
  title: string;
  summary: string;
};
export type SupportKnowledgeArticle = {
  title: string;
  summary?: string;
  canonical_url?: string;
  content?: { rendered_html?: string };
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value : undefined;
const textMap = (value: unknown) =>
  Object.fromEntries(
    Object.entries(record(value)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
export function normalizeBootstrap(value: unknown): SupportBootstrap {
  const raw = record(value);
  const messenger = record(raw.messenger ?? raw.messenger_config);
  const questions = Object.fromEntries(
    Object.entries(record(messenger.quick_questions)).map(([locale, items]) => [
      locale,
      Array.isArray(items)
        ? items.filter(
            (item): item is string =>
              typeof item === "string" && Boolean(item.trim()),
          )
        : [],
    ]),
  );
  return {
    brand_name: text(raw.brand_name) ?? "",
    show_attribution: raw.show_attribution !== false,
    calls: { enabled: record(raw.calls).enabled === true },
    messenger: {
      primary_color: text(messenger.primary_color),
      theme: text(messenger.theme),
      logo_url: text(messenger.logo_url),
      logo_asset_path: text(messenger.logo_asset_path),
      greeting: text(messenger.greeting),
      greetings: textMap(messenger.greetings),
      locale: text(messenger.locale),
      quick_questions: questions,
      launcher_labels: textMap(messenger.launcher_labels),
    },
  };
}
export function quickQuestions(
  config: SupportMessengerConfig | undefined,
  language: SupportLanguage,
) {
  const questions = config?.quick_questions ?? {};
  if (questions[language]?.length) return questions[language];
  if (config?.locale && questions[config.locale]?.length)
    return questions[config.locale];
  return [];
}
export function workspaceGreeting(
  config: SupportMessengerConfig | undefined,
  language: SupportLanguage,
) {
  return text(config?.greetings?.[language] ?? config?.greeting)?.trim();
}
export function firstName(value?: string | null) {
  return (value ?? "").trim().split(/\s+/)[0] || undefined;
}
export function initials(value?: string | null) {
  const words = (value ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  return (
    words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0][0]
  ).toUpperCase();
}
const avatarTints = [
  { background: "#f4dcae", color: "#8a5a0d" },
  { background: "#f4d3c4", color: "#8a3d1c" },
  { background: "#c9e4e2", color: "#1d5b55" },
] as const;
export function avatarTint(name?: string | null) {
  const value = (name ?? "").trim();
  let sum = 0;
  for (let index = 0; index < value.length; index += 1) sum += value.charCodeAt(index);
  return avatarTints[sum % avatarTints.length];
}
const entities: Record<string, string> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&rsquo;": "’",
  "&amp;": "&",
};
export function articleParagraphs(article: SupportKnowledgeArticle) {
  const html = article.content?.rendered_html;
  if (!html) return article.summary ? [article.summary] : [];
  return html
    .replace(/<\/(p|li|h[1-6]|pre)>|<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&lt;|&gt;|&quot;|&#39;|&rsquo;|&amp;/g, (entity) => entities[entity])
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}
