import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Modal,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { initialWindowMetrics } from "react-native-safe-area-context";
import type { StackshiftSupportClient, SupportConversation } from "./client";
import { listTime } from "./format";
import { supportCopy, type SupportLanguage } from "./copy";
import { SupportIcon } from "./support-icon";
import { StackshiftMessengerView, type MessengerProps } from "./messenger-view";
import { useBranding } from "./support-data";
import type { SupportTheme } from "./theme";
import { useSupportRealtime } from "./use-support-realtime";
import {
  BrandAvatar,
  CountBadge,
  InitialsStack,
  ios,
  PaletteProvider,
  resolvePalette,
  roles,
  useHostTheme,
} from "./ui";
export type SupportLauncherProps = {
  client: StackshiftSupportClient;
  language?: SupportLanguage;
  theme?: SupportTheme;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  messengerProps?: Omit<MessengerProps, "client" | "language" | "theme" | "onClose">;
};
export function SupportLauncher({
  client,
  language = "en",
  theme,
  onPress,
  style,
  messengerProps,
}: SupportLauncherProps) {
  const branding = useBranding(client),
    host = useHostTheme(theme),
    palette = resolvePalette(host, branding?.messenger),
    t = supportCopy(language);
  const [open, setOpen] = useState(false),
    [unread, setUnread] = useState(0),
    [preview, setPreview] = useState<SupportConversation>();
  const scope = useRef<AbortController | undefined>(undefined);
  const back = useRef<(() => boolean) | undefined>(undefined);
  const load = useCallback(async () => {
    const operation = scope.current,
      epoch = client.generation;
    if (!operation || !client.isAuthenticated) return;
    try {
      const page = await client.conversationPage(undefined, operation.signal);
      if (!operation.signal.aborted && epoch === client.generation) {
        setUnread(page.total_unread_count);
        setPreview(
          page.items.find(
            (item) =>
              item.unread_count > 0 &&
              item.last_message_preview &&
              item.last_message_author_type !== "contact",
          ),
        );
      }
    } catch {
      return;
    }
  }, [client]);
  useEffect(() => {
    scope.current = new AbortController();
    void load();
    const lifecycle = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    const unsubscribe = client.subscribe(() => {
      if (client.isAuthenticated) void load();
      else {
        setUnread(0);
        setPreview(undefined);
      }
    });
    return () => {
      scope.current?.abort();
      lifecycle.remove();
      unsubscribe();
    };
  }, [client, load]);
  useSupportRealtime(client, !open, () => void load());
  const callsEnabled = Boolean(branding?.calls.enabled && client.callMedia);
  useEffect(() => {
    if (onPress || !callsEnabled) return;
    const follow = (callId: string | null) => {
      if (callId) setOpen(true);
    };
    follow(client.callRequests.requested);
    return client.callRequests.subscribe(follow);
  }, [client, onPress, callsEnabled]);
  const size = ios ? 52 : 56,
    inset = initialWindowMetrics?.insets.bottom ?? 0;
  const close = () => {
    setOpen(false);
    void load();
  };
  const openMessenger = onPress ?? (() => setOpen(true));
  const brand = branding?.brand_name || t("support"),
    logo = branding?.messenger.logo_asset_path ?? branding?.messenger.logo_url;
  const author = preview
    ? preview.last_message_ai_generated || !preview.last_message_author_name
      ? t("ai")
      : preview.last_message_author_name
    : "";
  return (
    <PaletteProvider palette={palette}>
      <View
        pointerEvents="box-none"
        style={[
          {
            position: "absolute",
            right: 16,
            bottom: 16 + inset,
            width: 300,
            alignItems: "flex-end",
            gap: 12,
          },
          style,
        ]}
      >
        {preview && !open ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${author}, ${preview.last_message_preview}`}
            onPress={openMessenger}
            style={({ pressed }) => [
              roles.row,
              {
                width: "100%",
                alignItems: "flex-start",
                gap: 10,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: palette.line,
                backgroundColor: palette.surface,
                shadowColor: "#000000",
                shadowOpacity: 0.35,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 12 },
                elevation: 8,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            {preview.last_message_ai_generated || !preview.last_message_author_name ? (
              <BrandAvatar client={client} logo={logo} name={brand} size={32} />
            ) : (
              <InitialsStack names={[preview.last_message_author_name]} size={32} />
            )}
            <View style={[roles.fill, { gap: 2 }]}>
              <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: palette.muted }}>
                {`${author} · ${listTime(preview.last_activity_at, language)}`}
              </Text>
              <Text numberOfLines={3} style={{ fontSize: 14, lineHeight: 19, color: palette.fg }}>
                {preview.last_message_preview}
              </Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            unread ? `${t("openSupport")}, ${unread} ${t("unread")}` : t("openSupport")
          }
          onPress={openMessenger}
          style={({ pressed }) => [
            roles.center,
            {
              width: size,
              height: size,
              borderRadius: ios ? size / 2 : 16,
              backgroundColor: palette.accent,
              shadowColor: "#000000",
              shadowOpacity: 0.35,
              shadowRadius: 9,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <SupportIcon name="launcher20" color={palette.onAccent} size={24} />
          {unread ? (
            <View style={{ position: "absolute", top: -4, right: -4 }}>
              <CountBadge count={unread} ring={palette.bg} />
            </View>
          ) : null}
        </Pressable>
      </View>
      {onPress ? null : (
        <Modal
          visible={open}
          animationType="slide"
          presentationStyle={ios ? "pageSheet" : "fullScreen"}
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => {
            if (ios || !back.current?.()) close();
          }}
        >
          <StackshiftMessengerView
            backRef={back}
            {...messengerProps}
            client={client}
            language={language}
            theme={theme}
            active={open && messengerProps?.active !== false}
            onClose={close}
          />
        </Modal>
      )}
    </PaletteProvider>
  );
}
