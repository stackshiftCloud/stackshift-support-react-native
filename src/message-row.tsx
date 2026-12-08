import React, { useEffect, useRef, useState } from "react";
import { SupportIcon } from "./support-icon";
import { Pressable, Text, View } from "react-native";
import type {
  StackshiftSupportClient,
  SupportAttachment,
  SupportMessage,
} from "./client";
import { pickerCancelled, saveAttachment } from "./files";
import { supportCopy, type SupportLanguage } from "./copy";
import { clockTime } from "./format";
import { ChecksCard } from "./thread-parts";
import { isSystemLine } from "./timeline";
import { isVoiceNote } from "./voice";
import { VoiceNote } from "./voice-note";
import {
  BrandAvatar,
  InitialsStack,
  metrics,
  roles,
  type,
  usePalette,
} from "./ui";
export function MessageRow({
  client,
  message,
  language,
  first,
  last,
  seen,
  brandName,
  logo,
  actions,
}: {
  client: StackshiftSupportClient;
  message: SupportMessage;
  language: SupportLanguage;
  first: boolean;
  last: boolean;
  seen: boolean;
  brandName: string;
  logo?: string;
  actions?: React.ReactNode;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const scope = useRef<AbortController | undefined>(undefined);
  const [downloading, setDownloading] = useState<string>(),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    scope.current = new AbortController();
    return () => scope.current?.abort();
  }, [client]);
  async function download(file: SupportAttachment) {
    const operation = scope.current;
    if (!operation || downloading) return;
    setDownloading(file.id);
    setFailed(false);
    try {
      await saveAttachment(client, file, operation.signal);
    } catch (error) {
      if (!operation.signal.aborted && !pickerCancelled(error)) setFailed(true);
    } finally {
      if (!operation.signal.aborted) setDownloading(undefined);
    }
  }
  const outgoing = !message.ai_generated && message.author_type === "contact";
  const ai = Boolean(message.ai_generated) && !isSystemLine(message);
  const author = ai
    ? t("ai")
    : message.author_type === "staff"
      ? (message.author_name ?? t("team"))
      : t("system");
  const time = clockTime(message.created_at, language);
  const body = message.redacted_at ? t("removed") : (message.body ?? "");
  if (!outgoing && isSystemLine(message) && !message.attachments?.length)
    return (
      <Text
        style={[
          type.meta,
          { color: palette.muted, textAlign: "center", paddingVertical: 8 },
        ]}
      >
        {body}
      </Text>
    );
  const radius = metrics.bubble,
    tail = metrics.tail;
  const shape = {
    borderRadius: radius,
    ...(outgoing
      ? { borderBottomRightRadius: tail }
      : { borderTopLeftRadius: tail }),
  };
  const files = message.redacted_at ? [] : (message.attachments ?? []);
  const checks = ai && !message.redacted_at ? (message.ai_checks ?? []) : [];
  const voiceOnly = !body && files.length > 0 && files.every(isVoiceNote);
  return (
    <View
      style={{
        paddingTop: first ? 8 : 2,
        alignItems: outgoing ? "flex-end" : "stretch",
      }}
    >
      <View
        style={[
          roles.row,
          {
            alignItems: "flex-end",
            gap: 8,
            justifyContent: outgoing ? "flex-end" : "flex-start",
            paddingLeft: outgoing ? 48 : 0,
          },
        ]}
      >
        {outgoing ? null : (
          <View style={{ width: 28, paddingBottom: 2 }}>
            {last ? (
              ai || !message.author_name ? (
                <BrandAvatar
                  client={client}
                  logo={logo}
                  name={brandName}
                  size={28}
                  sparkle={ai}
                />
              ) : (
                <InitialsStack names={[message.author_name]} size={28} ring={palette.bg} />
              )
            ) : null}
          </View>
        )}
        <View style={outgoing ? { flexShrink: 1 } : [roles.fill, { gap: 4 }]}>
        {checks.length ? (
          <View style={{ alignSelf: "stretch", maxWidth: "86%" }}>
            <ChecksCard checks={checks} language={language} />
          </View>
        ) : null}
        <View
          style={[
            shape,
            {
              flexShrink: 1,
              ...(outgoing ? {} : { alignSelf: "flex-start", maxWidth: "86%" }),
              ...(voiceOnly
                ? { paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 8 }
                : { paddingHorizontal: 13, paddingVertical: 9 }),
              gap: 8,
              backgroundColor: outgoing ? palette.accentSoft : palette.surface,
              borderWidth: outgoing ? 0 : 1,
              borderColor: palette.line,
            },
          ]}
        >
          {body ? (
            <Text
              selectable
              style={[
                type.body,
                {
                  color: palette.fg,
                  fontStyle: message.redacted_at ? "italic" : "normal",
                },
              ]}
            >
              {body}
            </Text>
          ) : null}
          {files.map((file) =>
            isVoiceNote(file) && file.state === "ready" ? (
              <VoiceNote key={file.id} client={client} file={file} language={language} />
            ) : (
            <Pressable
              key={file.id}
              accessibilityRole="button"
              accessibilityLabel={`${t("download")} ${file.filename}`}
              accessibilityState={{
                disabled: Boolean(downloading) || file.state !== "ready",
              }}
              disabled={Boolean(downloading) || file.state !== "ready"}
              onPress={() => {
                void download(file);
              }}
              style={({ pressed }) => [
                roles.row,
                {
                  minHeight: metrics.touch,
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: palette.raised,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <SupportIcon
                name={file.declared_content_type.startsWith("image/") ? "image" : "file"}
                size={16}
                color={palette.muted}
              />
              <Text
                numberOfLines={1}
                style={[type.label, roles.fill, { color: palette.fg }]}
              >
                {file.filename}
              </Text>
              <Text style={[type.meta, { color: palette.muted }]}>
                {downloading === file.id
                  ? t("loading")
                  : file.state === "ready"
                    ? `${Math.ceil(file.byte_size / 1024)} KB`
                    : t("scanning")}
              </Text>
            </Pressable>
            ),
          )}
        </View>
        {outgoing ? null : actions}
        </View>
      </View>
      {last ? (
        <Text
          style={[
            type.meta,
            {
              color: palette.muted,
              paddingTop: 4,
              paddingLeft: outgoing ? 0 : 40,
              textAlign: outgoing ? "right" : "left",
            },
          ]}
        >
          {outgoing
            ? seen
              ? `${time} · ${t("seen")}`
              : time
            : `${author} · ${time}`}
        </Text>
      ) : null}
      {failed ? (
        <Text style={[type.meta, { color: palette.danger, paddingTop: 4 }]}>
          {t("fileError")}
        </Text>
      ) : null}
    </View>
  );
}
