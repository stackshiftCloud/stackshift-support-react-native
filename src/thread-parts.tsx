import React, { useState } from "react";
import { SupportIcon } from "./support-icon";
import { Pressable, Text, TextInput, View } from "react-native";
import type { StackshiftSupportClient } from "./client";
import type { SupportTeamMember } from "./branding";
import type {
  SendIntent,
  SupportAICheck,
  SupportVisitorProfile,
} from "./models";
import {
  formatSupportText,
  supportCopy,
  type SupportLanguage,
} from "./copy";
import {
  Card,
  InitialsStack,
  ios,
  metrics,
  roles,
  Strip,
  SupportButton,
  type,
  usePalette,
} from "./ui";
const checkText = { fontSize: 13, lineHeight: 18 };
export function ChecksCard({
  checks,
  language,
}: {
  checks: readonly SupportAICheck[];
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <View
      style={{
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 7,
        borderWidth: 1,
        borderColor: palette.line,
        borderRadius: 14,
        borderTopLeftRadius: 6,
        backgroundColor: palette.bg,
      }}
    >
      <View style={[roles.row, { gap: 6 }]}>
        <SupportIcon name="sparkles" size={15} color={palette.accentText} />
        <Text
          style={[checkText, roles.fill, { color: palette.fg, fontWeight: "600" }]}
        >
          {t("checkedAccount")}
        </Text>
        <Text style={[checkText, { color: palette.muted }]}>
          {checks.length === 1
            ? t("oneCheck")
            : formatSupportText(t("checks"), { count: checks.length })}
        </Text>
      </View>
      {checks.map((check, index) => (
        <View key={`${check.label}-${index}`} style={[roles.row, { alignItems: "flex-start", gap: 8 }]}>
          <SupportIcon name="check24" size={15} color={palette.success} style={{ marginTop: 1 }} />
          <Text style={[checkText, { color: palette.fg2 }]}>{check.label}</Text>
          <Text
            style={[checkText, roles.fill, { color: palette.muted, textAlign: "right" }]}
          >
            {check.detail}
          </Text>
        </View>
      ))}
    </View>
  );
}
export function FindingsCard({
  checks,
  language,
}: {
  checks: readonly SupportAICheck[];
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <Card style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
      <View style={roles.row}>
        <SupportIcon name="sparkles" size={15} color={palette.accentText} />
        <Text style={[type.label, roles.fill, { color: palette.fg, fontWeight: "600" }]}>
          {t("sentFindings")}
        </Text>
      </View>
      {checks.map((check, index) => (
        <Text key={`${check.label}-${index}`} style={[type.label, { color: palette.fg2 }]}>
          {`•  ${check.label}: ${check.detail}`}
        </Text>
      ))}
    </Card>
  );
}
const skippedEmail = new WeakSet<StackshiftSupportClient>();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function IdentityCard({
  client,
  profile,
  onSaved,
  language,
}: {
  client: StackshiftSupportClient;
  profile?: SupportVisitorProfile;
  onSaved: (profile: SupportVisitorProfile) => void;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const [email, setEmail] = useState(""),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [problem, setProblem] = useState(false),
    [skipped, setSkipped] = useState(skippedEmail.has(client));
  if (saved)
    return (
      <Text
        style={[type.label, { color: palette.muted, textAlign: "center", paddingVertical: 6 }]}
      >
        {t("emailSaved")}
      </Text>
    );
  if (
    !profile ||
    profile.email ||
    profile.identified ||
    client.currentSession?.identified ||
    skipped
  )
    return null;
  async function save() {
    const value = email.trim();
    if (!emailPattern.test(value)) {
      setProblem(true);
      return;
    }
    const epoch = client.generation;
    setSaving(true);
    setProblem(false);
    try {
      const next = await client.setProfile({ email: value });
      if (epoch !== client.generation) return;
      setSaved(true);
      onSaved(next);
    } catch {
      if (epoch === client.generation) setProblem(true);
    } finally {
      if (epoch === client.generation) setSaving(false);
    }
  }
  return (
    <Card style={{ paddingHorizontal: 14, paddingVertical: 14, gap: 12, marginVertical: 6 }}>
      <View style={{ gap: 2 }}>
        <Text style={[type.body, { color: palette.fg, fontWeight: "600" }]}>
          {t("replyWhere")}
        </Text>
        <Text style={[type.label, { color: palette.muted }]}>{t("replyDetail")}</Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={[type.meta, { color: palette.muted }]}>{t("email")}</Text>
        <TextInput
          accessibilityLabel={t("email")}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setProblem(false);
          }}
          placeholder={t("emailPlaceholder")}
          placeholderTextColor={palette.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="done"
          onSubmitEditing={() => {
            void save();
          }}
          editable={!saving}
          style={[
            type.body,
            {
              color: palette.fg,
              height: 42,
              paddingVertical: 0,
              paddingHorizontal: 12,
              borderRadius: metrics.field,
              backgroundColor: palette.raised,
            },
          ]}
        />
        {problem ? (
          <Text style={[type.meta, { color: palette.danger }]}>{t("emailInvalid")}</Text>
        ) : null}
      </View>
      <View style={[roles.row, { gap: 8 }]}>
        <SupportButton
          primary
          title={t("save")}
          disabled={saving}
          onPress={() => {
            void save();
          }}
          style={[roles.fill, { minHeight: 40, height: 40 }]}
        />
        <SupportButton
          title={t("notNow")}
          onPress={() => {
            skippedEmail.add(client);
            setSkipped(true);
          }}
          style={[roles.fill, { minHeight: 40, height: 40 }]}
        />
      </View>
    </Card>
  );
}
export function AnswerActions({
  language,
  onReply,
}: {
  language: SupportLanguage;
  onReply: (text: string) => void;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <View style={[roles.row, { flexWrap: "wrap", paddingTop: 2 }]}>
      {[t("fixedIt"), t("talkToPerson")].map((text) => (
        <Pressable
          key={text}
          accessibilityRole="button"
          accessibilityLabel={text}
          onPress={() => onReply(text)}
          style={({ pressed }) => [
            roles.center,
            {
              minHeight: 34,
              paddingHorizontal: 14,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: palette.strong,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text style={{ fontSize: 13, lineHeight: 18, color: palette.fg, fontWeight: "500" }}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}
export function PendingBubble({
  intent,
  sending,
  offline,
  failed,
  language,
}: {
  intent: SendIntent;
  sending: boolean;
  offline: boolean;
  failed: boolean;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <View style={{ alignItems: "flex-end", paddingTop: 8, paddingLeft: 48, gap: 4 }}>
      <View
        accessibilityLabel={t("pendingMessage")}
        style={{
          borderRadius: metrics.bubble,
          borderBottomRightRadius: metrics.tail,
          paddingHorizontal: 13,
          paddingVertical: 9,
          backgroundColor: palette.accentSoft,
          opacity: 0.7,
        }}
      >
        <Text selectable style={[type.body, { color: palette.fg }]}>
          {intent.body || "…"}
        </Text>
      </View>
      <View style={[roles.row, { gap: 4 }]}>
        {offline && !sending ? (
          <SupportIcon name="clock" size={13} color={palette.muted} />
        ) : null}
        <Text
          style={[type.meta, { color: failed && !offline ? palette.danger : palette.muted }]}
        >
          {sending
            ? t("sending")
            : offline
              ? t("waitingToSend")
              : failed
                ? t("pendingMessage")
                : t("sending")}
        </Text>
      </View>
    </View>
  );
}
export function WaitingStrip({
  members,
  label,
  language,
}: {
  members: readonly SupportTeamMember[];
  label?: string | null;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <Strip>
      <InitialsStack names={members.map((member) => member.display_name)} size={24} overlap={4} />
      <View style={[roles.fill, { gap: 1 }]} accessibilityLiveRegion="polite">
        <Text style={[type.label, { color: palette.fg, fontWeight: "600" }]}>
          {label ?? t("personReplies")}
        </Text>
        <Text style={[type.meta, { color: palette.muted }]}>{t("aiKeepsHelping")}</Text>
      </View>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: palette.warning }} />
    </Strip>
  );
}
export function OfflineStrip({ language }: { language: SupportLanguage }) {
  const palette = usePalette(),
    t = supportCopy(language);
  return (
    <Strip warning>
      <SupportIcon name="offline" size={ios ? 18 : 16} color={palette.warning} />
      <Text
        accessibilityLiveRegion="polite"
        style={[type.label, roles.fill, { color: palette.fg2 }]}
      >
        {t("offlineBanner")}
      </Text>
    </Strip>
  );
}
