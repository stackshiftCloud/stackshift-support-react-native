import React, { createContext, useContext, useState } from "react";
import {
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import type { StackshiftSupportClient } from "./client";
import { avatarTint, initials } from "./branding";
import { SupportIcon, type SupportIconName } from "./support-icon";
import {
  resolveSupportScheme,
  supportPalette,
  type SupportPalette,
  type SupportTheme,
} from "./theme";
export const ios = Platform.OS === "ios";
export const metrics = {
  touch: ios ? 44 : 48,
  gutter: 16,
  card: ios ? 14 : 16,
  field: ios ? 12 : 28,
  button: ios ? 12 : 20,
  chip: ios ? 999 : 8,
  bubble: ios ? 18 : 20,
  tail: 6,
  send: ios ? 36 : 40,
};
export const type = StyleSheet.create({
  greeting: ios
    ? { fontSize: 28, lineHeight: 34, fontWeight: "700" }
    : { fontSize: 26, lineHeight: 32, fontWeight: "500" },
  largeTitle: ios
    ? { fontSize: 34, lineHeight: 41, fontWeight: "700" }
    : { fontSize: 22, lineHeight: 28, fontWeight: "400" },
  title: ios
    ? { fontSize: 17, lineHeight: 22, fontWeight: "600" }
    : { fontSize: 16, lineHeight: 22, fontWeight: "500" },
  body: ios ? { fontSize: 16, lineHeight: 21 } : { fontSize: 15, lineHeight: 21 },
  label: ios ? { fontSize: 13, lineHeight: 18 } : { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12, lineHeight: 16 },
  small: { fontSize: 11, lineHeight: 14 },
});
const HostThemeContext = createContext<SupportTheme | undefined>(undefined);
const PaletteContext = createContext<SupportPalette | undefined>(undefined);
export function SupportThemeProvider({
  theme,
  children,
}: {
  theme?: SupportTheme;
  children: React.ReactNode;
}) {
  return (
    <HostThemeContext.Provider value={theme}>{children}</HostThemeContext.Provider>
  );
}
export function useHostTheme(theme?: SupportTheme) {
  const inherited = useContext(HostThemeContext);
  return theme ?? inherited;
}
export function PaletteProvider({
  palette,
  children,
}: {
  palette: SupportPalette;
  children: React.ReactNode;
}) {
  return (
    <PaletteContext.Provider value={palette}>{children}</PaletteContext.Provider>
  );
}
export function resolvePalette(
  host: SupportTheme | undefined,
  workspace?: { theme?: string; primary_color?: string },
) {
  return supportPalette(
    resolveSupportScheme(host?.colorScheme, workspace?.theme),
    host?.accent ?? workspace?.primary_color,
  );
}
export function usePalette() {
  const palette = useContext(PaletteContext),
    host = useContext(HostThemeContext);
  return palette ?? resolvePalette(host);
}
export const roles = StyleSheet.create({
  page: { padding: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  group: { gap: 8 },
  section: { gap: 16 },
  fill: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});
export function IconButton({
  label,
  icon,
  onPress,
  color,
  size = 22,
  disabled,
}: {
  label: string;
  icon: SupportIconName;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        roles.center,
        {
          width: metrics.touch,
          height: metrics.touch,
          borderRadius: metrics.touch / 2,
          opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
        },
      ]}
    >
      <SupportIcon name={icon} color={color ?? palette.fg} size={size} />
    </Pressable>
  );
}
export function SupportButton({
  title,
  onPress,
  disabled,
  primary = false,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        roles.center,
        {
          minHeight: metrics.touch,
          paddingHorizontal: 18,
          borderRadius: metrics.button,
          backgroundColor: primary ? palette.accent : "transparent",
          borderWidth: primary ? 0 : 1,
          borderColor: palette.strong,
          opacity: disabled ? 0.5 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Text
        style={[
          type.label,
          {
            fontWeight: "600",
            color: primary ? palette.onAccent : palette.fg,
            textAlign: "center",
          },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Feedback({
  text,
  action,
  onAction,
  tone = "muted",
}: {
  text: string;
  action?: string;
  onAction?: () => void;
  tone?: "muted" | "danger";
}) {
  const palette = usePalette();
  return (
    <View
      style={[roles.group, { paddingVertical: 8, alignItems: "center" }]}
      accessibilityLiveRegion="polite"
    >
      <Text
        style={[
          type.label,
          {
            color: tone === "danger" ? palette.danger : palette.muted,
            textAlign: "center",
          },
        ]}
      >
        {text}
      </Text>
      {action && onAction ? (
        <SupportButton title={action} onPress={onAction} />
      ) : null}
    </View>
  );
}
export function StateView({
  icon,
  title,
  detail,
  action,
  onAction,
  primary,
  danger,
}: {
  icon: SupportIconName;
  title: string;
  detail?: string;
  action?: string;
  onAction?: () => void;
  primary?: boolean;
  danger?: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      style={[roles.fill, roles.center, { padding: 32, gap: 6 }]}
      accessibilityLiveRegion="polite"
    >
      <View
        style={[
          roles.center,
          {
            width: 44,
            height: 44,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: palette.line,
            backgroundColor: palette.surface,
            marginBottom: 10,
          },
        ]}
      >
        <SupportIcon
          name={icon}
          size={24}
          color={danger ? palette.danger : palette.muted}
        />
      </View>
      <Text style={[type.title, { color: palette.fg, textAlign: "center" }]}>
        {title}
      </Text>
      {detail ? (
        <Text
          style={[type.label, { color: palette.muted, textAlign: "center" }]}
        >
          {detail}
        </Text>
      ) : null}
      {action && onAction ? (
        <SupportButton
          title={action}
          onPress={onAction}
          primary={primary}
          style={{ marginTop: 14 }}
        />
      ) : null}
    </View>
  );
}
export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = usePalette();
  return (
    <View
      style={[
        {
          borderRadius: metrics.card,
          borderWidth: 1,
          borderColor: palette.line,
          backgroundColor: palette.surface,
          overflow: "hidden",
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Chip({
  text,
  tone,
}: {
  text: string;
  tone: "warning" | "neutral" | "accent";
}) {
  const palette = usePalette();
  const colors = {
    warning: [palette.warningSoft, palette.warning],
    neutral: [palette.raised, palette.fg2],
    accent: [palette.accentSoft, palette.accentText],
  }[tone];
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: metrics.chip,
        paddingHorizontal: 8,
        paddingVertical: 1,
        backgroundColor: colors[0],
      }}
    >
      <Text style={{ fontSize: 12, lineHeight: 18, color: colors[1], fontWeight: "500" }}>
        {text}
      </Text>
    </View>
  );
}
export function DividerLabel({ text }: { text: string }) {
  const palette = usePalette();
  return (
    <View style={[roles.row, { paddingVertical: 10, gap: 10 }]}>
      <View style={[roles.fill, { height: 1, backgroundColor: palette.line }]} />
      <Text style={[type.meta, { color: palette.muted, fontWeight: "500" }]}>
        {text}
      </Text>
      <View style={[roles.fill, { height: 1, backgroundColor: palette.line }]} />
    </View>
  );
}
export function Strip({
  children,
  warning,
}: {
  children: React.ReactNode;
  warning?: boolean;
}) {
  const palette = usePalette();
  return (
    <View
      style={[
        roles.row,
        {
          paddingHorizontal: 16,
          paddingVertical: 10,
          gap: 10,
          backgroundColor: warning ? palette.warningSoft : palette.surface,
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: palette.line,
        },
      ]}
    >
      {children}
    </View>
  );
}
const badgeSizes: Record<number, number> = { 28: 12, 32: 13, 36: 15, 40: 16 };
export function BrandAvatar({
  client,
  logo,
  name,
  size,
  radius,
  sparkle = true,
  round = false,
}: {
  client: StackshiftSupportClient;
  logo?: string;
  name: string;
  size: number;
  radius?: number;
  sparkle?: boolean;
  round?: boolean;
}) {
  const palette = usePalette();
  const [failed, setFailed] = useState(false);
  const source = failed ? undefined : client.assetSource(logo);
  const badge = badgeSizes[size] ?? Math.round(size * 0.4);
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          roles.center,
          {
            width: size,
            height: size,
            borderRadius: round ? size / 2 : (radius ?? Math.round(size * 0.3)),
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.08)",
            backgroundColor: "#18141f",
            overflow: "hidden",
          },
        ]}
      >
        {source ? (
          <Image
            source={source}
            onError={() => setFailed(true)}
            style={{ width: size / 2, height: size / 2 }}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Text
            style={{
              color: "#ffffff",
              fontSize: Math.round(size * 0.45),
              fontWeight: "600",
            }}
          >
            {name.trim().slice(0, 1).toUpperCase()}
          </Text>
        )}
      </View>
      {sparkle ? (
        <View
          style={[
            roles.center,
            {
              position: "absolute",
              right: -3,
              bottom: -3,
              width: badge,
              height: badge,
              borderRadius: badge / 2,
              backgroundColor: palette.accent,
              borderWidth: 2,
              borderColor: palette.bg,
            },
          ]}
        >
          <SupportIcon name="sparklesFilled" size={badge - 5} color={palette.onAccent} />
        </View>
      ) : null}
    </View>
  );
}
export function InitialsStack({
  names,
  size = 26,
  overlap = 5,
  ring,
}: {
  names: readonly string[];
  size?: number;
  overlap?: number;
  ring?: string;
}) {
  const palette = usePalette();
  if (!names.length) return null;
  return (
    <View style={{ flexDirection: "row", margin: -2 }}>
      {names.slice(0, 3).map((name, index) => {
        const tint = avatarTint(name);
        return (
          <View
            key={`${name}-${index}`}
            style={[
              roles.center,
              {
                width: size + 4,
                height: size + 4,
                borderRadius: size / 2 + 2,
                marginLeft: index ? -(overlap + 4) : 0,
                backgroundColor: tint.background,
                borderWidth: 2,
                borderColor: ring ?? palette.surface,
              },
            ]}
          >
            <Text
              style={{
                color: tint.color,
                fontSize: Math.floor(size * 0.375),
                fontWeight: "600",
              }}
            >
              {initials(name)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
export function UnreadDot() {
  const palette = usePalette();
  return (
    <View
      style={{
        width: 9,
        height: 9,
        borderRadius: 4.5,
        backgroundColor: palette.accent,
      }}
    />
  );
}
export function CountBadge({ count, ring }: { count: number; ring: string }) {
  const palette = usePalette();
  if (count <= 0) return null;
  return (
    <View
      style={[
        roles.center,
        {
          minWidth: 20,
          height: 20,
          borderRadius: 10,
          paddingHorizontal: 5,
          backgroundColor: palette.badge,
          borderWidth: 2,
          borderColor: ring,
        },
      ]}
    >
      <Text
        style={{ color: "#ffffff", fontSize: 11, lineHeight: 13, fontWeight: "700" }}
      >
        {count > 99 ? "99+" : count}
      </Text>
    </View>
  );
}
export function PoweredBy({ text }: { text: string }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={text}
      onPress={() => {
        void Linking.openURL("https://stackshift.cloud");
      }}
      style={[roles.row, { justifyContent: "center", gap: 6, paddingVertical: 6 }]}
    >
      <View style={{ gap: 2 }}>
        {[0, 1, 2].map((bar) => (
          <View
            key={bar}
            style={{
              width: 10,
              height: 2,
              borderRadius: 1,
              backgroundColor: bar === 1 ? palette.accentText : palette.muted,
            }}
          />
        ))}
      </View>
      <Text style={[type.meta, { color: palette.muted }]}>{text}</Text>
    </Pressable>
  );
}
