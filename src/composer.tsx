import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { utf8Size } from "./models";
import type { ConversationStore } from "./conversation-store";
import { pickAndUpload, pickerCancelled, uploadVoiceNote } from "./files";
import { useVoiceRecorder } from "./voice-recorder";
import { voiceClock } from "./voice";
import { supportCopy, type SupportLanguage } from "./copy";
import { SupportIcon } from "./support-icon";
import {
  IconButton,
  SupportButton,
  ios,
  metrics,
  roles,
  type,
  usePalette,
} from "./ui";
export type VoiceBack = { owner: object; cancel: () => void };
export const VoiceBackContext = createContext<
  React.RefObject<VoiceBack | undefined> | undefined
>(undefined);
export function Composer({
  store,
  language,
  onCreated,
}: {
  store: ConversationStore;
  language: SupportLanguage;
  onCreated?: (id: string) => void;
}) {
  const palette = usePalette(),
    t = supportCopy(language),
    draft = store.draft;
  const [uploading, setUploading] = useState(false),
    [progress, setProgress] = useState(0),
    [fileError, setFileError] = useState(false);
  const scope = useRef<AbortController | undefined>(undefined);
  const voiceBack = useContext(VoiceBackContext),
    owner = useRef({}).current;
  const voiceScope = useRef<AbortController | undefined>(undefined);
  const [voiceUploading, setVoiceUploading] = useState(false),
    [voiceFailed, setVoiceFailed] = useState(false);
  const recorder = useVoiceRecorder((path) => {
    void uploadVoice(path);
  });
  async function uploadVoice(path: string) {
    voiceScope.current?.abort();
    const operation = new AbortController(),
      epoch = store.client.generation;
    voiceScope.current = operation;
    setVoiceUploading(true);
    setVoiceFailed(false);
    try {
      const file = await uploadVoiceNote(store.client, path, operation.signal);
      if (operation.signal.aborted || store.client.generation !== epoch) return;
      store.addAttachment(file);
      recorder.cancel();
      await send();
    } catch {
      if (!operation.signal.aborted) setVoiceFailed(true);
    } finally {
      if (!operation.signal.aborted) setVoiceUploading(false);
    }
  }
  function dismissVoice() {
    voiceScope.current?.abort();
    setVoiceUploading(false);
    setVoiceFailed(false);
    recorder.cancel();
  }
  useEffect(() => {
    scope.current = new AbortController();
    return () => {
      scope.current?.abort();
      voiceScope.current?.abort();
      if (voiceBack?.current?.owner === owner) voiceBack.current = undefined;
    };
  }, [store, store.client.generation]);
  async function attach() {
    const operation = scope.current,
      epoch = store.client.generation;
    if (!operation || uploading) return;
    setUploading(true);
    setFileError(false);
    setProgress(0);
    try {
      const file = await pickAndUpload(
        store.client,
        operation.signal,
        (value) => {
          if (!operation.signal.aborted) setProgress(value);
        },
      );
      if (!operation.signal.aborted && store.client.generation === epoch)
        store.addAttachment(file);
    } catch (error) {
      if (!operation.signal.aborted && !pickerCancelled(error))
        setFileError(true);
    } finally {
      if (!operation.signal.aborted) setUploading(false);
    }
  }
  async function send() {
    const operation = scope.current,
      id = await store.send();
    if (!operation?.signal.aborted && id) onCreated?.(id);
  }
  const tooLong = utf8Size(draft.body) > 16384;
  const valid =
    Boolean(draft.intent) ||
    (!tooLong &&
      Boolean(draft.body.trim() || draft.attachments.length) &&
      draft.attachments.every((file) => file.state === "ready"));
  const recording = recorder.state !== "idle";
  const starting = recorder.state === "requesting";
  if (voiceBack) {
    if (recording) voiceBack.current = { owner, cancel: dismissVoice };
    else if (voiceBack.current?.owner === owner) voiceBack.current = undefined;
  }
  const voiceBusy = recording || voiceUploading;
  const sendable = store.canSend && !draft.sending && !uploading && !voiceBusy && valid;
  const showMic =
    !draft.intent && !draft.sending && !draft.body && !draft.attachments.length;
  const notice = draft.error
    ? store.offline
      ? undefined
      : t(draft.intent ? "failed" : "invalid")
    : fileError
      ? t("fileError")
      : tooLong
        ? t("tooLong")
        : undefined;
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: palette.line,
        backgroundColor: palette.bg,
        paddingHorizontal: 10,
        paddingTop: 8,
        paddingBottom: 8,
        gap: 6,
      }}
    >
      {notice ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[type.meta, { color: palette.danger, paddingHorizontal: 6 }]}
        >
          {notice}
        </Text>
      ) : null}
      {draft.attachments.map((file) => (
        <View
          key={file.id}
          style={[
            roles.row,
            {
              marginHorizontal: 4,
              paddingLeft: 12,
              borderRadius: 10,
              backgroundColor: palette.surface,
              borderWidth: 1,
              borderColor: palette.line,
            },
          ]}
        >
          <SupportIcon
            name={file.declared_content_type.startsWith("image/") ? "image" : "file"}
            size={16}
            color={palette.muted}
          />
          <Text numberOfLines={1} style={[type.label, roles.fill, { color: palette.fg }]}>
            {file.filename}
          </Text>
          <Text
            style={[
              type.meta,
              {
                color: ["rejected", "deleted"].includes(file.state)
                  ? palette.danger
                  : palette.muted,
              },
            ]}
          >
            {t(
              file.state === "ready"
                ? "ready"
                : ["rejected", "deleted"].includes(file.state)
                  ? "rejected"
                  : "scanning",
            )}
          </Text>
          <IconButton
            label={`${t("remove")} ${file.filename}`}
            icon="close"
            size={ios ? 16 : 18}
            color={palette.muted}
            onPress={() => store.removeAttachment(file.id)}
          />
        </View>
      ))}
      {recording ? (
        <View
          accessibilityRole="none"
          accessibilityLiveRegion="polite"
          style={[roles.row, { gap: 10, paddingHorizontal: 6 }]}
        >
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: palette.danger,
              opacity: starting || recorder.seconds % 2 ? 0.45 : 1,
            }}
          />
          {starting ? (
            <Text style={[type.meta, roles.fill, { color: palette.muted }]}>
              {t("voiceStarting")}
            </Text>
          ) : (
            <Text style={[type.meta, roles.fill, { color: palette.fg, fontVariant: ["tabular-nums"] }]}>
              {voiceClock(recorder.seconds)} / 5:00
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cancelRecording")}
            onPress={dismissVoice}
            style={({ pressed }) => [
              roles.center,
              { minHeight: metrics.touch, paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text style={[type.label, { color: palette.fg, fontWeight: "600" }]}>{t("cancel")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("sendVoice")}
            accessibilityState={{ disabled: starting }}
            disabled={starting}
            onPress={() => {
              void recorder.stop();
            }}
            style={({ pressed }) => [
              roles.center,
              {
                minHeight: 32,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: palette.accent,
                opacity: starting ? 0.5 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <Text style={[type.label, { color: palette.onAccent, fontWeight: "600" }]}>{t("send")}</Text>
          </Pressable>
        </View>
      ) : null}
      {voiceUploading ? (
        <View accessibilityLiveRegion="polite" style={[roles.row, { paddingHorizontal: 6 }]}>
          <ActivityIndicator color={palette.muted} />
          <Text style={[type.meta, { color: palette.muted }]}>{t("voiceSending")}</Text>
        </View>
      ) : null}
      {voiceFailed || recorder.error ? (
        <View
          accessibilityRole="alert"
          style={{
            marginHorizontal: 4,
            padding: 12,
            gap: 8,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: palette.danger,
          }}
        >
          <Text style={[type.label, { color: palette.danger }]}>
            {t(
              voiceFailed
                ? "voiceFailed"
                : recorder.error === "permission"
                  ? "voicePermission"
                  : "voiceRecordFailed",
            )}
          </Text>
          <View style={roles.row}>
            {voiceFailed && recorder.file ? (
              <SupportButton
                title={t("retry")}
                disabled={voiceUploading}
                onPress={() => {
                  if (recorder.file) void uploadVoice(recorder.file);
                }}
              />
            ) : null}
            <SupportButton title={t("cancel")} onPress={dismissVoice} />
          </View>
        </View>
      ) : null}
      {uploading ? (
        <View style={[roles.row, { paddingHorizontal: 6 }]}>
          <ActivityIndicator color={palette.muted} />
          <Text style={[type.meta, { color: palette.muted }]}>
            {t("uploading")} {Math.round(progress * 100)}%
          </Text>
        </View>
      ) : null}
      <View style={[roles.row, { alignItems: "flex-end", gap: 4 }]}>
        <View style={{ margin: (40 - metrics.touch) / 2 }}>
          <IconButton
            label={t("attach")}
            icon="attach"
            size={21}
            color={palette.muted}
            onPress={() => {
              void attach();
            }}
            disabled={!store.canSend || uploading || voiceBusy || draft.attachments.length >= 5}
          />
        </View>
        <View
          style={[
            roles.fill,
            {
              minHeight: 40,
              justifyContent: "center",
              borderRadius: 20,
              paddingHorizontal: 14,
              paddingVertical: ios ? 9 : 8,
              backgroundColor: ios ? palette.surface : palette.raised,
              borderWidth: ios ? 1 : 0,
              borderColor: palette.line,
            },
          ]}
        >
          <TextInput
            accessibilityLabel={t("message")}
            placeholder={t("message")}
            placeholderTextColor={palette.muted}
            multiline
            scrollEnabled
            value={draft.body}
            onChangeText={(value) => store.setBody(value)}
            editable={store.canSend && !voiceBusy}
            style={[
              type.body,
              {
                color: palette.fg,
                maxHeight: 128,
                padding: 0,
                textAlignVertical: "top",
              },
            ]}
          />
        </View>
        {showMic ? (
          <View style={{ margin: (40 - metrics.touch) / 2 }}>
            <IconButton
              label={t("recordVoice")}
              icon="mic"
              size={21}
              color={palette.muted}
              onPress={() => {
                setVoiceFailed(false);
                void recorder.start();
              }}
              disabled={!store.canSend || uploading || voiceBusy}
            />
          </View>
        ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            draft.sending ? "sending" : draft.intent ? "retryOriginal" : "send",
          )}
          accessibilityState={{ disabled: !sendable }}
          disabled={!sendable}
          onPress={() => {
            void send();
          }}
          style={({ pressed }) => [
            roles.center,
            {
              width: metrics.touch,
              height: metrics.touch,
              marginVertical: (40 - metrics.touch) / 2,
              marginHorizontal: (metrics.send - metrics.touch) / 2,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <View
            style={[
              roles.center,
              {
                width: metrics.send,
                height: metrics.send,
                borderRadius: metrics.send / 2,
                backgroundColor: sendable ? palette.accent : palette.raised,
              },
            ]}
          >
            {draft.sending ? (
              <ActivityIndicator color={palette.onAccent} />
            ) : (
              <SupportIcon
                name={draft.intent ? "refresh22" : "send22"}
                size={18}
                color={sendable ? palette.onAccent : palette.muted}
              />
            )}
          </View>
        </Pressable>
        )}
      </View>
    </View>
  );
}
