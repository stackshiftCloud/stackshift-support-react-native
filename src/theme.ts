export type SupportColorScheme = "light" | "dark";
export type SupportTheme = {
  colorScheme?: SupportColorScheme;
  accent?: string;
};
export type SupportPalette = {
  scheme: SupportColorScheme;
  bg: string;
  surface: string;
  raised: string;
  line: string;
  strong: string;
  fg: string;
  fg2: string;
  muted: string;
  success: string;
  warning: string;
  warningSoft: string;
  danger: string;
  badge: string;
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
};
export const defaultSupportAccent = "#7f0df2";
const neutrals = {
  dark: {
    bg: "#121214",
    surface: "#1b1b1f",
    raised: "#242429",
    line: "rgba(255,255,255,0.08)",
    strong: "#35353d",
    fg: "#ffffff",
    fg2: "#d4d4d8",
    muted: "#a1a1aa",
    success: "#34d399",
    warning: "#fbbf24",
    warningSoft: "rgba(251,191,36,0.12)",
    danger: "#f87171",
    badge: "#ef4444",
  },
  light: {
    bg: "#ffffff",
    surface: "#f6f6f8",
    raised: "#ececf0",
    line: "#e7e6eb",
    strong: "#d7d6de",
    fg: "#1c1b22",
    fg2: "#3a3944",
    muted: "#6b6a76",
    success: "#0f7352",
    warning: "#8a4f00",
    warningSoft: "#fdf1dc",
    danger: "#c92a43",
    badge: "#dc2626",
  },
};
export function parseHex(value?: string | null) {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((value ?? "").trim());
  if (!match) return undefined;
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1];
  const number = parseInt(hex, 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255] as const;
}
const toHex = (channels: readonly number[]) =>
  `#${channels
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
export function mixColor(color: string, amount: number, base: string) {
  const a = parseHex(color),
    b = parseHex(base);
  if (!a || !b) return color;
  return toHex(a.map((channel, index) => channel * amount + b[index] * (1 - amount)));
}
export function luminance(color: string) {
  const channels = parseHex(color);
  if (!channels) return 0;
  const [r, g, b] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function onAccentColor(accent: string) {
  return luminance(accent) > 0.179 ? "#111114" : "#ffffff";
}
export function normalizedAccent(value?: string | null) {
  const channels = parseHex(value);
  return channels ? toHex(channels) : undefined;
}
export function supportPalette(
  scheme: SupportColorScheme,
  accentValue?: string | null,
): SupportPalette {
  const accent = normalizedAccent(accentValue) ?? defaultSupportAccent;
  const dark = scheme === "dark";
  return {
    scheme,
    ...neutrals[scheme],
    accent,
    onAccent: onAccentColor(accent),
    accentText: dark
      ? mixColor(accent, 0.45, "#ffffff")
      : mixColor(accent, 0.82, "#000000"),
    accentSoft: dark
      ? mixColor(accent, 0.26, "#121214")
      : mixColor(accent, 0.13, "#ffffff"),
  };
}
export function resolveSupportScheme(
  host?: SupportColorScheme,
  workspace?: string | null,
): SupportColorScheme {
  if (host) return host;
  return workspace === "light" ? "light" : "dark";
}
