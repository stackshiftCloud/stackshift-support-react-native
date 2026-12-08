import React, { useEffect, useState } from "react";
import { SupportIcon } from "./support-icon";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import type { StackshiftSupportClient } from "./client";
import {
  articleParagraphs,
  type SupportKnowledgeArticle,
  type SupportKnowledgeResult,
} from "./branding";
import { supportCopy, type SupportLanguage } from "./copy";
import {
  Card,
  IconButton,
  ios,
  metrics,
  roles,
  StateView,
  SupportButton,
  type,
  usePalette,
} from "./ui";
export function HelpView({
  client,
  language,
  focus,
}: {
  client: StackshiftSupportClient;
  language: SupportLanguage;
  focus: boolean;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<SupportKnowledgeResult[]>(),
    [searching, setSearching] = useState(false),
    [failed, setFailed] = useState(false),
    [open, setOpen] = useState<SupportKnowledgeResult>();
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setResults(undefined);
      setFailed(false);
      return;
    }
    const operation = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      client.searchKnowledge(text, language, 10, operation.signal).then(
        (items) => {
          if (operation.signal.aborted) return;
          setResults(items);
          setFailed(false);
          setSearching(false);
        },
        () => {
          if (operation.signal.aborted) return;
          setFailed(true);
          setSearching(false);
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      operation.abort();
    };
  }, [client, language, query]);
  if (open)
    return (
      <ArticleView
        client={client}
        language={language}
        result={open}
        onBack={() => setOpen(undefined)}
      />
    );
  return (
    <ScrollView
      style={roles.fill}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
    >
      <Card style={[roles.row, { minHeight: 48, paddingHorizontal: 14, gap: 10 }]}>
        <SupportIcon name="search" color={palette.muted} size={18} />
        <TextInput
          accessibilityLabel={t("searchHelp")}
          placeholder={t("searchHelp")}
          placeholderTextColor={palette.muted}
          autoFocus={focus}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCorrect={false}
          style={[type.body, roles.fill, { color: palette.fg, paddingVertical: 10 }]}
        />
        {searching ? <ActivityIndicator color={palette.muted} /> : null}
      </Card>
      {failed ? (
        <StateView
          danger
          icon="error"
          title={t("loadErrorTitle")}
          detail={t("loadErrorDetail")}
        />
      ) : !query.trim() ? (
        <Text style={[type.label, { color: palette.muted, textAlign: "center", paddingTop: 24 }]}>
          {t("helpPrompt")}
        </Text>
      ) : results && !results.length && !searching ? (
        <Text style={[type.label, { color: palette.muted, textAlign: "center", paddingTop: 24 }]}>
          {t("noResults")}
        </Text>
      ) : results?.length ? (
        <Card>
          {results.map((item, index) => (
            <Pressable
              key={`${item.locale}/${item.slug}`}
              accessibilityRole="button"
              onPress={() => setOpen(item)}
              style={({ pressed }) => [
                roles.row,
                {
                  minHeight: metrics.touch,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderTopWidth: index ? 1 : 0,
                  borderTopColor: palette.line,
                  backgroundColor: pressed ? palette.raised : "transparent",
                },
              ]}
            >
              <View style={[roles.fill, { gap: 2 }]}>
                <Text style={[type.body, { color: palette.fg, fontWeight: "500" }]}>
                  {item.title}
                </Text>
                {item.summary ? (
                  <Text numberOfLines={2} style={[type.label, { color: palette.muted }]}>
                    {item.summary}
                  </Text>
                ) : null}
              </View>
              <SupportIcon name="chevronRight" size={16} color={palette.muted} />
            </Pressable>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}
function ArticleView({
  client,
  language,
  result,
  onBack,
}: {
  client: StackshiftSupportClient;
  language: SupportLanguage;
  result: SupportKnowledgeResult;
  onBack: () => void;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const [article, setArticle] = useState<SupportKnowledgeArticle>(),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const operation = new AbortController();
    setFailed(false);
    client.knowledgeArticle(result.locale, result.slug, operation.signal).then(
      (value) => {
        if (!operation.signal.aborted) setArticle(value);
      },
      () => {
        if (!operation.signal.aborted) setFailed(true);
      },
    );
    return () => operation.abort();
  }, [client, result, attempt]);
  const canonical = article?.canonical_url;
  return (
    <View style={roles.fill}>
      <View style={[roles.row, { paddingHorizontal: 4 }]}>
        <IconButton
          label={t("back")}
          icon={ios ? "back" : "backArrow"}
          size={ios ? 24 : 22}
          color={ios ? palette.accentText : palette.fg}
          onPress={onBack}
        />
      </View>
      {failed ? (
        <StateView
          danger
          icon="error"
          title={t("articleError")}
          action={t("retry")}
          onAction={() => setAttempt((value) => value + 1)}
        />
      ) : !article ? (
        <ActivityIndicator
          style={{ paddingTop: 24 }}
          color={palette.muted}
          accessibilityLabel={t("loading")}
        />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}>
          <Text accessibilityRole="header" style={[type.greeting, { color: palette.fg }]}>
            {article.title}
          </Text>
          {articleParagraphs(article).map((line, index) => (
            <Text key={index} selectable style={[type.body, { color: palette.fg2 }]}>
              {line}
            </Text>
          ))}
          {canonical?.startsWith("https://") ? (
            <SupportButton
              title={t("openArticle")}
              onPress={() => {
                void Linking.openURL(canonical);
              }}
            />
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
