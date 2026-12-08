import assert from "node:assert/strict";
import { test } from "node:test";
import {
  articleParagraphs,
  avatarTint,
  initials,
  normalizeBootstrap,
  quickQuestions,
} from "../src/branding";
import { formatSupportText, supportCopy } from "../src/copy";
import { onAccentColor, supportPalette } from "../src/theme";
import {
  isAIReply,
  isSystemLine,
  needsIdentity,
  showsAnswerActions,
  supportTimeline,
} from "../src/timeline";
import { listTime } from "../src/format";
import type { SupportData } from "../src/support-data";
import { continueConversation, continueStatus, presenceLine } from "../src/format";
import type { SupportConversationRecord, SupportMessage } from "../src/models";
import { client, json } from "./fixture";

const record = (
  extra: Partial<SupportConversationRecord> = {},
): SupportConversationRecord => ({
  id: "a",
  state: "open",
  created_at: "2026-12-06T10:00:00Z",
  last_activity_at: "2026-12-06T10:00:00Z",
  ...extra,
});
const message = (
  sequence: number,
  at: string,
  extra: Partial<SupportMessage> = {},
): SupportMessage => ({
  id: `m${sequence}`,
  conversation_id: "a",
  sequence,
  body: `body ${sequence}`,
  created_at: at,
  author_type: "contact",
  ...extra,
});

test("palette follows the accent and picks readable text on it", () => {
  const dark = supportPalette("dark", "#7f0df2");
  assert.equal(dark.bg, "#121214");
  assert.equal(dark.accent, "#7f0df2");
  assert.equal(dark.onAccent, "#ffffff");
  assert.equal(supportPalette("light", "#ffd400").onAccent, "#111114");
  assert.equal(onAccentColor("#0f766e"), "#ffffff");
  assert.equal(supportPalette("dark", "not a colour").accent, "#7f0df2");
  assert.equal(supportPalette("light").bg, "#ffffff");
});

test("bootstrap decodes messenger or messenger_config", () => {
  const fromMessenger = normalizeBootstrap({
    brand_name: "Acme",
    show_attribution: false,
    messenger: {
      primary_color: "#0f766e",
      quick_questions: { fr: ["Pourquoi ?", 4], en: ["Why?"] },
      logo_asset_path: "/support/native/v1/assets/x",
    },
  });
  assert.equal(fromMessenger.brand_name, "Acme");
  assert.equal(fromMessenger.show_attribution, false);
  assert.equal(fromMessenger.messenger.primary_color, "#0f766e");
  assert.deepEqual(quickQuestions(fromMessenger.messenger, "fr"), ["Pourquoi ?"]);
  assert.deepEqual(quickQuestions(fromMessenger.messenger, "pcm"), []);
  const fromConfig = normalizeBootstrap({
    messenger_config: { primary_color: "#ea580c", theme: "light" },
  });
  assert.equal(fromConfig.messenger.primary_color, "#ea580c");
  assert.equal(fromConfig.messenger.theme, "light");
  assert.equal(fromConfig.show_attribution, true);
});

test("initials, article text and copy placeholders", () => {
  assert.equal(initials("Ada Obi"), "AO");
  assert.equal(initials("Tunde"), "T");
  assert.deepEqual(
    articleParagraphs({
      title: "T",
      content: { rendered_html: "<p>One &amp; two</p><ul><li>Three</li></ul>" },
    }),
    ["One & two", "• Three"],
  );
  assert.equal(
    formatSupportText(supportCopy("fr")("greetingNamed"), { name: "Ada" }),
    "Bonjour Ada",
  );
});

test("timeline groups bubbles, adds day dividers and places the handover", () => {
  const messages = [
    message(1, "2026-12-05T10:00:00Z"),
    message(2, "2026-12-06T10:00:00Z"),
    message(3, "2026-12-06T10:01:00Z"),
    message(4, "2026-12-06T10:02:00Z", { author_type: "staff", ai_generated: true }),
    message(5, "2026-12-06T10:10:00Z", { author_type: "staff", ai_generated: true }),
  ];
  const conversation = record({
    ai_state: "waiting_for_person",
    handover: {
      handed_over_at: "2026-12-06T10:05:00Z",
      checks: [{ label: "Errors", detail: "214 timeouts" }],
      expected_wait_label: null,
    },
  });
  const entries = supportTimeline(conversation, messages, {
    identity: needsIdentity(conversation, messages),
    actions: showsAnswerActions(conversation, messages, true),
  });
  assert.deepEqual(
    entries.map((entry) => entry.kind),
    ["day", "message", "day", "message", "message", "message", "handover", "identity", "message"],
  );
  const bubbles = entries.filter((entry) => entry.kind === "message");
  assert.deepEqual(
    bubbles.map((entry) => [entry.first, entry.last]),
    [
      [true, true],
      [true, false],
      [false, true],
      [true, true],
      [true, true],
    ],
  );
});

test("answer chips ride on the latest AI answer entry", () => {
  const answered = [
    message(1, "2026-12-06T10:00:00Z"),
    message(2, "2026-12-06T10:01:00Z", { author_type: "system", ai_generated: true }),
  ];
  const entries = supportTimeline(record(), answered, { identity: false, actions: true });
  assert.deepEqual(
    entries.map((entry) => (entry.kind === "message" ? [entry.kind, entry.actions] : [entry.kind])),
    [["day"], ["message", false], ["message", true]],
  );
});

test("answer actions show only under the latest AI answer before handover", () => {
  const answered = [
    message(1, "2026-12-06T10:00:00Z"),
    message(2, "2026-12-06T10:01:00Z", { author_type: "staff", ai_generated: true }),
  ];
  assert.equal(showsAnswerActions(record({ ai_state: "answering" }), answered, true), true);
  assert.equal(showsAnswerActions(record(), answered, false), false);
  assert.equal(
    showsAnswerActions(record({ ai_state: "waiting_for_person" }), answered, true),
    false,
  );
  assert.equal(showsAnswerActions(record(), answered.slice(0, 1), true), false);
  assert.equal(needsIdentity(record(), answered), false);
});

test("client calls bootstrap, availability, help and localised messages", async () => {
  const requests: string[] = [];
  const sdk = client(async (url) => {
    requests.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/bootstrap"))
      return json({ brand_name: "Acme", messenger: { primary_color: "#2563eb" }, show_attribution: true });
    if (url.pathname.endsWith("/availability"))
      return json({ open: true, team: { members: [], reply_time_label: null }, ai: { answers_now: true } });
    if (url.pathname.endsWith("/knowledge/search"))
      return json({ items: [{ article_id: "1", locale: "en", slug: "domains", title: "Domains", summary: "" }] });
    if (url.pathname.includes("/knowledge/articles/"))
      return json({ title: "Domains", canonical_url: "https://help.example.test/domains" });
    return json({ items: [], previous_sequence: null, next_sequence: null });
  });
  const first = sdk.branding();
  assert.equal(sdk.branding(), first);
  assert.equal((await first).messenger.primary_color, "#2563eb");
  assert.equal(sdk.brandingValue?.brand_name, "Acme");
  assert.equal((await sdk.availability("fr")).ai?.answers_now, true);
  assert.equal((await sdk.searchKnowledge(" domain ", "en", 99))[0].slug, "domains");
  assert.equal((await sdk.knowledgeArticle("en", "domains")).title, "Domains");
  await sdk.messagePage("a", { locale: "pcm" });
  assert.deepEqual(requests, [
    "/support/native/v1/bootstrap",
    "/support/native/v1/availability?locale=fr",
    "/support/native/v1/knowledge/search?locale=en&q=domain&limit=25",
    "/support/native/v1/knowledge/articles/en/domains",
    "/support/native/v1/conversations/a/messages?locale=pcm",
  ]);
  assert.deepEqual(sdk.assetSource("/support/native/v1/assets/x"), {
    uri: "https://api.example.test/support/native/v1/assets/x",
    headers: { Authorization: "Bearer access" },
  });
  assert.equal(sdk.assetSource("http://insecure.example.test/logo.png"), undefined);
  sdk.destroy();
});

test("AI replies sent as system messages are AI answers, system events stay system lines", () => {
  const reply = message(2, "2026-12-06T10:01:00Z", { author_type: "system", ai_generated: true });
  const event = message(3, "2026-12-06T10:02:00Z", {
    author_type: "system",
    ai_generated: true,
    system_event: "agent_joined",
  });
  assert.equal(isAIReply(reply), true);
  assert.equal(isSystemLine(reply), false);
  assert.equal(isSystemLine(event), true);
  assert.equal(isSystemLine(message(4, "2026-12-06T10:03:00Z", { author_type: "system" })), true);
  assert.equal(
    showsAnswerActions(record(), [message(1, "2026-12-06T10:00:00Z"), reply], true),
    true,
  );
  assert.equal(showsAnswerActions(record(), [reply, event], true), false);
});

test("list times read now, minutes, then clock, weekday and date", () => {
  const now = new Date(2026, 11, 6, 15, 0);
  const at = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  assert.equal(listTime(at(0), "en", now), "Now");
  assert.equal(listTime(at(2), "en", now), "2 min");
  assert.equal(listTime(at(24 * 60), "en", now), "Yesterday");
});

test("presence line uses reply minutes and falls back to the label", () => {
  const data = (team: object) =>
    ({ availability: { ai: { answers_now: true }, team } }) as unknown as SupportData;
  assert.equal(
    presenceLine(data({ reply_minutes: 5, reply_time_label: "Replies in about 5 min" }), "en"),
    "AI answers now · team in about 5 min",
  );
  assert.equal(presenceLine(data({ reply_minutes: 5 }), "en", true), "Team in about 5 min");
  assert.equal(
    presenceLine(data({ reply_minutes: null, reply_time_label: "Replies soon" }), "en"),
    "AI answers now · Replies soon",
  );
});

test("avatar tint is the same for a person on every surface", () => {
  assert.deepEqual(avatarTint("Ada"), { background: "#f4d3c4", color: "#8a3d1c" });
  assert.deepEqual(avatarTint("  Ada "), avatarTint("Ada"));
  assert.deepEqual(avatarTint("Aa"), { background: "#f4dcae", color: "#8a5a0d" });
  assert.deepEqual(avatarTint("Ac"), { background: "#c9e4e2", color: "#1d5b55" });
});

test("Continue picks the first open conversation in list order and its status", () => {
  const items = [
    record({ id: "r", state: "resolved" }),
    record({ id: "w", ai_state: "waiting_for_person", created_at: "2026-12-01T10:00:00Z" }),
    record({ id: "n", created_at: "2026-12-06T11:00:00Z" }),
  ];
  assert.equal(continueConversation(items)?.id, "w");
  assert.equal(continueConversation([record({ state: "resolved" })]), undefined);
  assert.deepEqual(continueStatus(items[1], 4, "en"), {
    text: "Waiting for the team · about 4 min",
    tone: "warning",
  });
  assert.deepEqual(continueStatus(items[1], null, "en"), {
    text: "Waiting for the team",
    tone: "warning",
  });
  assert.deepEqual(continueStatus(record({ ai_state: "answering" }), 4, "en"), {
    text: "Answered by AI",
    tone: "muted",
  });
  assert.equal(continueStatus(record(), 4, "en"), undefined);
});
