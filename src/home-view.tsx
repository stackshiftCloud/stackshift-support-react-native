import React, { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { StackshiftSupportClient, SupportConversation } from "./client";
import {
  firstName,
  quickQuestions,
  workspaceGreeting,
} from "./branding";
import { formatSupportText, supportCopy, type SupportLanguage } from "./copy";
import { continueConversation, continueStatus } from "./format";
import { SupportIcon } from "./support-icon";
import { useSupportData } from "./support-data";
import {
  BrandAvatar,
  Card,
  InitialsStack,
  ios,
  metrics,
  roles,
  type,
  UnreadDot,
  usePalette,
} from "./ui";
export function conversationTitle(item: SupportConversation) {
  return item.title ?? item.last_message_preview ?? "";
}
export function HomeView({
  client,
  language,
  conversations,
  onAsk,
  onOpen,
  onSearch,
  onClose,
}: {
  client: StackshiftSupportClient;
  language: SupportLanguage;
  conversations: readonly SupportConversation[];
  onAsk: (text: string) => void;
  onOpen: (id: string) => void;
  onSearch: () => void;
  onClose?: () => void;
}) {
  const palette = usePalette(),
    data = useSupportData(),
    t = supportCopy(language);
  const [question, setQuestion] = useState("");
  const branding = data?.branding,
    brand = branding?.brand_name || t("support"),
    logo = branding?.messenger.logo_asset_path ?? branding?.messenger.logo_url;
  const name = firstName(data?.profile?.display_name);
  const ai = data?.availability?.ai?.answers_now,
    team = data?.availability?.team,
    members = team?.members ?? [],
    teamVisible = members.length > 0 || Boolean(team?.reply_time_label);
  const current = continueConversation(conversations);
  const status = current
    ? continueStatus(current, team?.reply_minutes, language)
    : undefined;
  const questions = quickQuestions(branding?.messenger, language);
  function ask() {
    const text = question.trim();
    if (!text) return;
    setQuestion("");
    onAsk(text);
  }
  return (
    <ScrollView
      style={roles.fill}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 14 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[roles.row, { height: ios ? 52 : 64, gap: 12, marginRight: -8, marginBottom: -10 }]}>
        <BrandAvatar client={client} logo={logo} name={brand} size={32} radius={9} sparkle={false} />
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[
            roles.fill,
            { color: palette.fg, fontSize: ios ? 17 : 18, lineHeight: 24, fontWeight: "600" },
          ]}
        >
          {brand}
        </Text>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            onPress={onClose}
            style={({ pressed }) => [
              roles.center,
              { width: 48, height: 48, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <View
              style={[
                roles.center,
                ios
                  ? { width: 30, height: 30, borderRadius: 15, backgroundColor: palette.raised }
                  : undefined,
              ]}
            >
              <SupportIcon name="close" size={18} color={ios ? palette.fg2 : palette.fg} />
            </View>
          </Pressable>
        ) : null}
      </View>
      <View style={{ gap: 4 }}>
        <Text style={[type.greeting, { color: palette.fg }]}>
          {name ? formatSupportText(t("greetingNamed"), { name }) : t("greeting")}
        </Text>
        <Text style={[type.body, { color: palette.muted }]}>
          {workspaceGreeting(branding?.messenger, language) ?? t("greetingDetail")}
        </Text>
      </View>
      {ai || teamVisible ? (
        <Card>
          {ai ? (
            <View style={[roles.row, { paddingVertical: 12, paddingHorizontal: 14, gap: 12 }]}>
              <BrandAvatar client={client} logo={logo} name={brand} size={32} />
              <View style={[roles.fill, { gap: 1 }]}>
                <Text style={[type.body, { color: palette.fg, fontWeight: "600" }]}>
                  {t("ai")}
                </Text>
                <Text style={[type.label, { color: palette.muted }]}>{t("aiDetail")}</Text>
              </View>
              <View style={[roles.row, { gap: 6 }]}>
                <View
                  style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: palette.success }}
                />
                <Text style={[type.meta, { color: palette.success }]}>{t("now")}</Text>
              </View>
            </View>
          ) : null}
          {ai && teamVisible ? (
            <View style={{ height: 1, backgroundColor: palette.line }} />
          ) : null}
          {teamVisible ? (
            <View style={[roles.row, { paddingVertical: 12, paddingHorizontal: 14, gap: 12 }]}>
              <InitialsStack names={members.map((member) => member.display_name)} size={26} />
              <View style={[roles.fill, { gap: 1 }]}>
                <Text style={[type.body, { color: palette.fg, fontWeight: "600" }]}>
                  {t("team")}
                </Text>
                {team?.reply_time_label ? (
                  <Text style={[type.label, { color: palette.muted }]}>
                    {team.reply_time_label}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}
      <View
        style={[
          roles.row,
          {
            height: 50,
            gap: 10,
            paddingLeft: 16,
            paddingRight: 7,
            borderRadius: metrics.field,
            borderWidth: 1,
            borderColor: ios ? palette.line : "transparent",
            backgroundColor: ios ? palette.surface : palette.raised,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={t("ask")}
          placeholder={t("ask")}
          placeholderTextColor={palette.muted}
          value={question}
          onChangeText={setQuestion}
          onSubmitEditing={ask}
          returnKeyType="send"
          style={[type.body, roles.fill, { color: palette.fg, paddingVertical: 0 }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("send")}
          accessibilityState={{ disabled: !question.trim() }}
          disabled={!question.trim()}
          onPress={ask}
          hitSlop={4}
          style={[
            roles.center,
            { width: 36, height: 36, borderRadius: 18, backgroundColor: palette.accent },
          ]}
        >
          <SupportIcon name="send22" size={18} color={palette.onAccent} />
        </Pressable>
      </View>
      {current ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpen(current.id)}
          style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
        >
          <Card style={[roles.row, { paddingVertical: 12, paddingHorizontal: 14, gap: 12 }]}>
            <BrandAvatar client={client} logo={logo} name={brand} size={36} />
            <View style={[roles.fill, { gap: 2 }]}>
              <Text style={[type.meta, { color: palette.muted }]}>{t("continueLabel")}</Text>
              <Text numberOfLines={1} style={[type.body, { color: palette.fg, fontWeight: "600" }]}>
                {conversationTitle(current)}
              </Text>
              {status ? (
                <Text
                  numberOfLines={1}
                  style={[
                    type.label,
                    { color: status.tone === "warning" ? palette.warning : palette.muted },
                  ]}
                >
                  {status.text}
                </Text>
              ) : null}
            </View>
            {current.unread_count ? <UnreadDot /> : null}
          </Card>
        </Pressable>
      ) : null}
      {questions.length ? (
        <View style={{ gap: 8 }}>
          <Text style={[type.label, { color: palette.muted, fontWeight: "500" }]}>
            {t("quickQuestions")}
          </Text>
          <Card>
            {questions.map((item, index) => (
              <Pressable
                key={`${item}-${index}`}
                accessibilityRole="button"
                onPress={() => onAsk(item)}
                style={({ pressed }) => [
                  roles.row,
                  {
                    minHeight: metrics.touch,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    borderTopWidth: index ? 1 : 0,
                    borderTopColor: palette.line,
                    backgroundColor: pressed ? palette.raised : "transparent",
                  },
                ]}
              >
                <Text style={[type.body, roles.fill, { color: palette.fg }]}>{item}</Text>
                <SupportIcon name="chevronRight" size={16} color={palette.muted} />
              </Pressable>
            ))}
          </Card>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="search"
        accessibilityLabel={t("searchHelp")}
        onPress={onSearch}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
      >
        <View
          style={[
            roles.row,
            {
              height: 46,
              paddingHorizontal: 14,
              gap: 10,
              borderRadius: metrics.field,
              borderWidth: 1,
              borderColor: ios ? palette.line : "transparent",
              backgroundColor: ios ? palette.surface : palette.raised,
            },
          ]}
        >
          <SupportIcon name="search" color={palette.muted} size={18} />
          <Text style={[type.body, { color: palette.muted }]}>{t("searchHelp")}</Text>
        </View>
      </Pressable>
    </ScrollView>
  );
}
