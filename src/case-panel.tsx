import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { CaseStore } from "./case-store";
import { confirmationExpired } from "./cases";
import { caseCopy } from "./case-copy";
import { resolveSupportLanguage, supportCopy, supportDateLocale } from "./copy";
import { Card, Feedback, roles, SupportButton, type, usePalette } from "./ui";
export function CasePanel({
  store,
  language,
}: {
  store: CaseStore;
  language: string;
}) {
  const palette = usePalette(),
    copy = caseCopy(language),
    t = copy.text;
  if (!store.value?.case && !store.loading && !store.error) return null;
  const body = [type.body, { color: palette.fg2 }];
  return (
    <Card style={{ padding: 14, gap: 12 }}>
      <Text style={[type.title, { color: palette.fg }]}>{t("title")}</Text>
      {store.loading ? (
        <ActivityIndicator
          accessibilityLabel={supportCopy(language)("loading")}
          color={palette.muted}
        />
      ) : null}
      {store.value?.case ? (
        <>
          <Text style={body}>{copy.state(store.value.case.state)}</Text>
          {copy.engineering(store.value.case.engineering_status) ? (
            <Text style={body}>
              {copy.engineering(store.value.case.engineering_status)}
            </Text>
          ) : null}
          {store.value.case.questions.map((q, index) => (
            <Text key={index} style={body}>
              {q.prompt[resolveSupportLanguage(language)] ?? q.prompt.en ?? ""}
            </Text>
          ))}
        </>
      ) : null}
      {store.confirmed ? <Feedback text={t("confirmed")} /> : null}
      {store.error || store.value?.confirmations.some(confirmationExpired) ? (
        <Feedback
          text={t(store.error ? "error" : "expired")}
          action={t("reload")}
          onAction={() => {
            void store.refresh();
          }}
        />
      ) : null}
      {store.value?.confirmations.map((receipt) => (
        <View key={receipt.receipt_id} style={roles.group}>
          <Text selectable style={[type.label, { color: palette.fg, fontWeight: "600" }]}>
            {receipt.operation}
          </Text>
          {Object.keys(receipt.arguments)
            .sort()
            .map((key) => (
              <Text selectable key={key} style={body}>
                {key}: {String(receipt.arguments[key])}
              </Text>
            ))}
          <Text style={[type.meta, { color: palette.muted }]}>
            {t("expires")}:{" "}
            {new Date(receipt.expires_at).toLocaleString(
              supportDateLocale(language),
            )}
          </Text>
          {confirmationExpired(receipt) ? (
            <Text style={body}>{t("expired")}</Text>
          ) : null}
          <SupportButton
            primary
            title={t(
              store.pending === receipt.receipt_id ? "pending" : "confirm",
            )}
            disabled={
              Boolean(store.pending) ||
              store.error ||
              store.loading ||
              confirmationExpired(receipt)
            }
            onPress={() => {
              void store.confirm(receipt);
            }}
          />
        </View>
      ))}
    </Card>
  );
}
