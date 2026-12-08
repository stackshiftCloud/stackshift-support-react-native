import assert from "node:assert/strict";
import { test } from "node:test";
import { caseCopy, caseText } from "../src/case-copy";
import {
  resolveSupportLanguage,
  supportCopy,
  supportDateLocale,
  supportText,
} from "../src/copy";

const sameInFrench = new Set(["message", "messages", "minutesAgo"]);
const sameInPidgin = new Set([
  "support",
  "message",
  "send",
  "team",
  "ai",
  "system",
  "home",
  "messages",
  "help",
  "close",
  "now",
  "continueLabel",
  "quickQuestions",
  "searchHelp",
  "you",
  "today",
  "yesterday",
  "oneCheck",
  "checks",
  "email",
  "emailPlaceholder",
  "save",
  "openSupport",
  "poweredBy",
  "cancel",
  "cancelRecording",
  "sendVoice",
  "playVoice",
  "pauseVoice",
  "voiceProgress",
  "minutesAgo",
  "aiPrefix",
  "aboutMinutes",
  "more",
]);

function assertTranslated(
  catalog: Record<"en" | "fr" | "pcm", Record<string, string>>,
  french: Set<string>,
  pidgin: Set<string>,
) {
  assert.deepEqual(
    Object.keys(catalog.fr).sort(),
    Object.keys(catalog.en).sort(),
  );
  assert.deepEqual(
    Object.keys(catalog.pcm).sort(),
    Object.keys(catalog.en).sort(),
  );
  for (const key of Object.keys(catalog.en)) {
    for (const language of ["en", "fr", "pcm"] as const)
      assert.ok(catalog[language][key]?.trim(), `${language}.${key} is blank`);
    assert.equal(
      catalog.fr[key] === catalog.en[key],
      french.has(key),
      `${key} French must differ from English unless allowlisted`,
    );
    assert.equal(
      catalog.pcm[key] === catalog.en[key],
      pidgin.has(key),
      `${key} Pidgin must differ from English unless allowlisted`,
    );
  }
}

test("every copy key has French and Pidgin text", () => {
  assertTranslated(supportText, sameInFrench, sameInPidgin);
});

test("every case key has French and Pidgin text", () => {
  assertTranslated(caseText, new Set(), new Set());
});

test("language tags resolve to en, fr or pcm with English fallback", () => {
  assert.equal(resolveSupportLanguage("fr"), "fr");
  assert.equal(resolveSupportLanguage("fr-FR"), "fr");
  assert.equal(resolveSupportLanguage("FR_ca"), "fr");
  assert.equal(resolveSupportLanguage("pcm-NG"), "pcm");
  assert.equal(resolveSupportLanguage("de-DE"), "en");
  assert.equal(resolveSupportLanguage(undefined), "en");
  assert.equal(supportCopy("fr-FR")("send"), "Envoyer");
  assert.equal(supportCopy("xx")("send"), "Send");
  assert.equal(supportDateLocale("pcm"), "en-NG");
});

test("case states fall back and unknown engineering status is hidden", () => {
  const copy = caseCopy("pcm");
  assert.equal(
    copy.state("waiting_for_customer"),
    caseText.pcm.waitingForCustomer,
  );
  assert.equal(copy.state("constructor"), caseText.pcm.active);
  assert.equal(copy.engineering("verified"), caseText.pcm.engineeringVerified);
  assert.equal(copy.engineering("future_status"), undefined);
  assert.equal(copy.engineering(null), undefined);
});
