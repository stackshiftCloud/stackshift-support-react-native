import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { avatarTint, initials } from "./branding";
import {
  fullScreenPhases,
  phaseIsLive,
  SupportCallController,
  type SupportCallPhase,
  type SupportReconnectDetail,
} from "./call-controller";
import {
  callAI,
  callIsLive,
  callStaff,
  type SupportCall,
  type SupportCallback,
  type SupportCallParticipant,
  type SupportCallSegment,
} from "./call-models";
import {
  callClock,
  callDuration,
  callOrdinal,
  callWait,
  supportCallCopy,
  type SupportCallTextKey,
} from "./call-copy";
import type { StackshiftSupportClient } from "./client";
import { supportCopy, supportDateLocale, type SupportLanguage } from "./copy";
import { SupportIcon, type SupportIconName } from "./support-icon";
import type { SupportPalette } from "./theme";
import { ios, roles, usePalette } from "./ui";

type Copy = ReturnType<typeof supportCallCopy>;

export function useCallController(client: StackshiftSupportClient) {
  const controller = SupportCallController.for(client);
  useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  return controller;
}

export function useCallSetup(
  client: StackshiftSupportClient,
  enabled: boolean,
  active: boolean,
  onOpen: (conversationId: string) => void,
) {
  const calls = SupportCallController.for(client);
  calls.enabled = enabled;
  calls.deviceLabel ??= Platform.OS === "ios" ? "iPhone" : "Android";
  calls.announce ??= (text) => AccessibilityInfo.announceForAccessibility(text);
  const supported = calls.supported;
  const latest = useRef(onOpen);
  latest.current = onOpen;
  useEffect(() => {
    if (!supported || !active) return;
    const detach = client.realtime.attach(calls.realtimeHandler);
    void calls.refreshActive();
    return detach;
  }, [client, calls, supported, active]);
  useEffect(() => {
    if (!supported) return;
    const follow = (callId: string | null) => {
      if (!callId) return;
      void calls.open(callId).then((conversationId) => {
        if (conversationId) latest.current(conversationId);
      });
    };
    follow(client.callRequests.requested);
    return client.callRequests.subscribe(follow);
  }, [client, calls, supported]);
  return calls;
}

function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

function elapsed(call: SupportCall | undefined, now: number) {
  if (!call) return 0;
  if (!callIsLive(call)) return call.duration_seconds;
  const start = Date.parse(call.connected_at ?? call.started_at ?? "");
  return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : call.duration_seconds;
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

function tokens(palette: SupportPalette) {
  const dark = palette.scheme === "dark";
  return {
    dangerSolid: "#d6334d",
    successSoft: dark ? "rgba(52,211,153,0.12)" : "rgba(15,115,82,0.12)",
    dangerSoft: dark ? "rgba(248,113,113,0.12)" : "rgba(201,42,67,0.12)",
    infoSoft: dark ? "#172438" : "#e6effd",
    inset: dark ? "#161619" : "#f0f0f3",
    control: dark ? "#6b6b75" : "#9b9aa6",
    ring: "rgba(255,255,255,0.5)",
  };
}

const text = {
  cap: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
  body: { fontSize: 14, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 20 },
  h2: { fontSize: 18, lineHeight: 26, fontWeight: "600" },
  title: { fontSize: 20, lineHeight: 28, fontWeight: "600" },
} satisfies Record<string, TextStyle>;

function Bars({ heights, color }: { heights: number[]; color: string }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[roles.row, { gap: 2, height: 16 }]}
    >
      {heights.map((height, index) => (
        <View key={index} style={{ width: 3, height, borderRadius: 2, backgroundColor: color }} />
      ))}
    </View>
  );
}

function Dot({ color }: { color: string }) {
  return <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />;
}

function Line() {
  const palette = usePalette();
  return <View style={{ height: 1, backgroundColor: palette.line }} />;
}

function CallButton({
  title,
  onPress,
  primary,
  height = 44,
  icon,
  busy,
  style,
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
  height?: number;
  icon?: SupportIconName;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = usePalette();
  const color = primary ? palette.onAccent : palette.fg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(busy) }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        roles.row,
        roles.center,
        {
          height,
          paddingHorizontal: 16,
          gap: 8,
          borderRadius: 10,
          backgroundColor: primary ? palette.accent : palette.raised,
          borderWidth: primary ? 0 : 1,
          borderColor: palette.strong,
          opacity: pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon ? <SupportIcon name={icon} size={18} color={color} /> : null}
          <Text style={[text.body, { color, fontWeight: "500" }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

function GhostButton({
  title,
  onPress,
  height = 32,
  color,
}: {
  title: string;
  onPress: () => void;
  height?: number;
  color?: string;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        roles.center,
        {
          minHeight: height,
          paddingHorizontal: height >= 44 ? 12 : 8,
          borderRadius: 8,
          backgroundColor: pressed ? palette.raised : "transparent",
        },
      ]}
    >
      <Text style={[text.small, { color: color ?? palette.muted }]}>{title}</Text>
    </Pressable>
  );
}

function RoundButton({
  icon,
  label,
  on,
  disabled,
  onPress,
}: {
  icon: SupportIconName;
  label: string;
  on?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(on), disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        roles.center,
        {
          width: 48,
          height: 48,
          borderRadius: 24,
          borderWidth: 1,
          borderColor: on ? palette.fg : palette.strong,
          backgroundColor: on ? palette.fg : palette.raised,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <SupportIcon name={icon} size={20} color={on ? palette.bg : palette.fg} />
    </Pressable>
  );
}

function EndButton({
  label,
  onPress,
  width = 48,
  height = 48,
}: {
  label: string;
  onPress: () => void;
  width?: number;
  height?: number;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        roles.center,
        {
          width,
          height,
          borderRadius: height / 2,
          backgroundColor: tokens(palette).dangerSolid,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <SupportIcon name="callEnd20" size={width < 48 ? 18 : 22} color="#ffffff" />
    </Pressable>
  );
}

function Ringed({
  children,
  color,
  size,
}: {
  children: React.ReactNode;
  color: string;
  size: number;
}) {
  const palette = usePalette();
  return (
    <View
      style={[
        roles.center,
        { width: size + 12, height: size + 12, borderRadius: (size + 12) / 2, backgroundColor: color },
      ]}
    >
      <View
        style={[
          roles.center,
          { width: size + 8, height: size + 8, borderRadius: (size + 8) / 2, backgroundColor: palette.bg },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

function CallAvatar({
  client,
  participant,
  size,
  speaking,
}: {
  client: StackshiftSupportClient;
  participant?: SupportCallParticipant;
  size: number;
  speaking: boolean;
}) {
  const palette = usePalette();
  const [failed, setFailed] = useState(false);
  const staff = participant?.kind === "staff";
  const tint = avatarTint(participant?.display_name);
  const source = staff && !failed ? client.assetSource(participant?.avatar_url ?? undefined) : undefined;
  const face = (
    <View
      style={[
        roles.center,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          backgroundColor: staff ? tint.background : palette.raised,
        },
      ]}
    >
      {source ? (
        <Image
          source={source}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
          accessibilityIgnoresInvertColors
        />
      ) : staff ? (
        <Text style={{ color: tint.color, fontSize: size * 0.31, fontWeight: "600" }}>
          {initials(participant?.display_name)}
        </Text>
      ) : (
        <SupportIcon name="bot" size={size * 0.31} color={palette.fg} />
      )}
    </View>
  );
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ margin: -6 }}>
      <Ringed size={size} color={speaking ? tokens(palette).ring : "transparent"}>
        {face}
      </Ringed>
    </View>
  );
}

function Chip({ label, icon }: { label: string; icon?: SupportIconName }) {
  const palette = usePalette(),
    token = tokens(palette);
  return (
    <View
      style={[
        roles.row,
        {
          alignSelf: "flex-start",
          gap: 6,
          height: 24,
          paddingHorizontal: 8,
          borderRadius: 12,
          backgroundColor: token.inset,
          borderWidth: 1,
          borderColor: palette.line,
        },
      ]}
    >
      {icon ? <SupportIcon name={icon} size={13} color={palette.muted} /> : null}
      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "500", color: palette.muted }}>
        {label}
      </Text>
    </View>
  );
}

function speakerLabel(speaker: SupportCallSegment["speaker"], copy: Copy) {
  if (speaker.kind === "contact") return copy("you");
  if (speaker.kind === "ai") return copy("assistant");
  return firstName(speaker.display_name);
}

function CaptionRow({ label, children }: { label?: string; children: React.ReactNode }) {
  const palette = usePalette();
  return (
    <View accessible style={[roles.row, { alignItems: "flex-start", gap: 8, paddingVertical: 6 }]}>
      <Text style={[text.cap, { width: 72, paddingTop: 3, color: palette.muted }]}>{label ?? ""}</Text>
      <View style={roles.fill}>{children}</View>
    </View>
  );
}

function Captions({
  calls,
  copy,
  paused,
  label,
}: {
  calls: SupportCallController;
  copy: Copy;
  paused: boolean;
  label: string;
}) {
  const palette = usePalette();
  const scroll = useRef<ScrollView>(null);
  const segments = calls.segments;
  return (
    <ScrollView
      ref={scroll}
      accessibilityLabel={label}
      accessibilityLiveRegion={paused ? "none" : "polite"}
      style={[roles.fill, { opacity: paused ? 0.45 : 1 }]}
      contentContainerStyle={{ paddingVertical: 10, paddingHorizontal: 20 }}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
    >
      {segments.map((segment, index) => {
        const rank = segments.length - 1 - index;
        const tone = paused ? palette.muted : rank === 0 ? palette.fg : rank <= 2 ? palette.fg2 : palette.muted;
        return (
          <View key={segment.id}>
            {segment.speaker.kind === "system" ? (
              <CaptionRow>
                <Chip label={segment.text} />
              </CaptionRow>
            ) : segment.text ? (
              <CaptionRow label={speakerLabel(segment.speaker, copy)}>
                <Text style={[text.body, { color: tone }]}>{segment.text}</Text>
              </CaptionRow>
            ) : null}
            {segment.activity ? (
              <CaptionRow>
                <Chip label={segment.activity.label} icon="check" />
              </CaptionRow>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

function reconnectTitle(detail: SupportReconnectDetail, copy: Copy) {
  if (detail.reason === "network_changed")
    return detail.network === "cellular" ? copy("mobileData") : copy("networkChanged");
  if (detail.reason === "lost") return copy("connectionLost");
  return copy("reconnecting");
}

function reconnectSecondsLeft(detail: SupportReconnectDetail, now: number) {
  const deadline = detail.deadline_at ? Date.parse(detail.deadline_at) : NaN;
  return Number.isNaN(deadline) ? undefined : Math.max(0, Math.ceil((deadline - now) / 1000));
}

function liveStatus(
  calls: SupportCallController,
  phase: SupportCallPhase,
  seconds: number,
  copy: Copy,
) {
  if (phase === "connecting") return copy("connecting");
  const clock = callClock(seconds);
  if (phase === "reconnecting") return ios ? copy("reconnecting") : copy("reconnectingAt", clock);
  const staff = callStaff(calls.call);
  if (calls.sharing && staff) return `${copy("onCallWith", firstName(staff.display_name))} · ${clock}`;
  return copy("onCall", clock);
}

function LiveHeader({
  calls,
  phase,
  brand,
  copy,
  seconds,
}: {
  calls: SupportCallController;
  phase: SupportCallPhase;
  brand: string;
  copy: Copy;
  seconds: number;
}) {
  const palette = usePalette();
  const waiting = phase === "connecting" || phase === "reconnecting";
  return (
    <View
      style={[
        roles.row,
        {
          gap: 0,
          paddingTop: 4,
          paddingHorizontal: 12,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: palette.line,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy("minimise")}
        onPress={() => calls.minimise()}
        style={({ pressed }) => [
          roles.center,
          { width: 44, height: 44, borderRadius: 8, backgroundColor: pressed ? palette.raised : "transparent" },
        ]}
      >
        <SupportIcon name="chevronDown" size={20} color={palette.muted} />
      </Pressable>
      <View accessible style={[roles.fill, { alignItems: "center" }]}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[text.body, { color: palette.fg, fontWeight: "600" }]}
        >
          {brand}
        </Text>
        <View style={[roles.row, { gap: 6 }]}>
          <Dot color={waiting ? palette.warning : palette.success} />
          <Text style={[text.cap, { color: palette.muted }]}>
            {liveStatus(calls, phase, seconds, copy)}
          </Text>
        </View>
      </View>
      <View style={{ width: 44, height: 44 }} />
    </View>
  );
}

function MicCard({ calls, copy }: { calls: SupportCallController; copy: Copy }) {
  const palette = usePalette();
  const [choosing, setChoosing] = useState(false);
  const hearing = calls.inputLevel > 0.05;
  const lit = Math.round(calls.inputLevel * 12);
  const device = calls.devices.find((item) => item.id === calls.inputDeviceId);
  return (
    <View
      style={{
        marginHorizontal: 16,
        marginBottom: 16,
        padding: 14,
        gap: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: palette.line,
        backgroundColor: palette.surface,
      }}
    >
      <View style={[roles.row, { gap: 8 }]}>
        <Text style={[text.body, roles.fill, { color: palette.fg, fontWeight: "500" }]}>
          {copy("yourMic")}
        </Text>
        {calls.devices.length > 1 ? (
          <GhostButton
            title={copy("change")}
            color={palette.accentText}
            onPress={() => setChoosing((value) => !value)}
          />
        ) : null}
      </View>
      {device ? <Text style={[text.cap, { color: palette.muted }]}>{device.label}</Text> : null}
      {choosing
        ? calls.devices.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: item.id === calls.inputDeviceId }}
              onPress={() => {
                calls.setInputDevice(item.id);
                setChoosing(false);
              }}
              style={[roles.row, { minHeight: 44, gap: 10 }]}
            >
              <Text style={[text.small, roles.fill, { color: palette.fg }]}>{item.label}</Text>
              {item.id === calls.inputDeviceId ? (
                <SupportIcon name="check" size={16} color={palette.success} />
              ) : null}
            </Pressable>
          ))
        : null}
      <View
        accessible
        accessibilityLabel={copy("yourMic")}
        accessibilityValue={{ now: Math.round(calls.inputLevel * 100), min: 0, max: 100 }}
        style={[roles.row, { gap: 3 }]}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 2,
              backgroundColor: index < lit ? palette.success : palette.raised,
            }}
          />
        ))}
      </View>
      <Text style={[text.cap, { color: hearing ? palette.success : palette.muted }]}>
        {hearing ? copy("hearYou") : copy("sayHello")}
      </Text>
    </View>
  );
}

function Controls({
  calls,
  phase,
  copy,
  bottom,
}: {
  calls: SupportCallController;
  phase: SupportCallPhase;
  copy: Copy;
  bottom: number;
}) {
  const palette = usePalette();
  const reconnecting = phase === "reconnecting",
    connecting = phase === "connecting";
  return (
    <View
      style={{
        alignItems: "center",
        gap: 12,
        paddingTop: 14,
        paddingHorizontal: 20,
        paddingBottom: bottom,
        borderTopWidth: 1,
        borderTopColor: palette.line,
      }}
    >
      <View style={[roles.row, { gap: 12 }]}>
        <RoundButton
          icon={calls.muted ? "micOff" : "mic"}
          label={calls.muted ? copy("unmute") : copy("mute")}
          on={calls.muted}
          disabled={reconnecting}
          onPress={() => calls.setMuted(!calls.muted)}
        />
        {calls.speakerAvailable ? (
          <RoundButton
            icon="speaker"
            label={copy("speaker")}
            on={calls.audioRoute === "speaker"}
            disabled={reconnecting}
            onPress={() => {
              void calls.toggleSpeaker();
            }}
          />
        ) : null}
        {!connecting && calls.screenShareAllowed ? (
          <RoundButton
            icon="screenShare"
            label={calls.sharing ? copy("stopShare") : copy("share")}
            on={calls.sharing}
            disabled={reconnecting}
            onPress={() => {
              void calls.toggleShare();
            }}
          />
        ) : null}
        {!connecting && !reconnecting ? (
          <RoundButton
            icon="captions"
            label={calls.captions ? copy("captionsOn") : copy("captionsOff")}
            on={calls.captions}
            onPress={() => calls.toggleCaptions()}
          />
        ) : null}
        <EndButton
          label={connecting ? copy("cancelCall") : copy("endCall")}
          onPress={() => {
            void calls.hangUp();
          }}
        />
      </View>
      {phase === "ai" ? (
        <View style={[roles.row, { alignSelf: "stretch", justifyContent: "space-between" }]}>
          <GhostButton
            title={copy("talkToPerson")}
            height={44}
            onPress={() => {
              void calls.requestPerson();
            }}
          />
          <GhostButton title={copy("typeInstead")} height={44} onPress={() => calls.minimise()} />
        </View>
      ) : !reconnecting ? (
        <GhostButton title={copy("typeInstead")} height={44} onPress={() => calls.minimise()} />
      ) : null}
      {!connecting && calls.screenShareAllowed && !calls.sharing ? (
        <Text style={[text.cap, { color: palette.muted, textAlign: "center" }]}>
          {copy("shareNote")}
        </Text>
      ) : null}
    </View>
  );
}

function LiveCall({
  calls,
  phase,
  brand,
  language,
  bottom,
}: {
  calls: SupportCallController;
  phase: SupportCallPhase;
  brand: string;
  language: SupportLanguage;
  bottom: number;
}) {
  const palette = usePalette(),
    token = tokens(palette),
    copy = supportCallCopy(language),
    t = supportCopy(language);
  const now = useNow(true);
  const call = calls.call;
  const seconds = elapsed(call, now);
  const staffCall = callStaff(call);
  const staff = phase === "person" || phase === "reconnecting" ? staffCall : undefined;
  const lead = staff ?? callAI(call);
  const speaking = calls.speaking(lead?.id);
  const leadName = staff?.display_name ?? copy("assistantName", brand);
  const person = staffCall ? firstName(staffCall.display_name) : copy("assistantName", brand);
  const header = (
    <LiveHeader calls={calls} phase={phase} brand={brand} copy={copy} seconds={seconds} />
  );
  if (phase === "connecting")
    return (
      <>
        {header}
        <View style={[roles.fill, roles.center, { padding: 24, gap: 14 }]}>
          <Ringed size={72} color={palette.strong}>
            <View
              style={[roles.center, { width: 72, height: 72, borderRadius: 36, backgroundColor: palette.raised }]}
            >
              <SupportIcon name="bot" size={26} color={palette.muted} />
            </View>
          </Ringed>
          <Text style={[text.h2, { color: palette.fg, textAlign: "center" }]}>
            {copy("connectingTo", brand)}
          </Text>
          <Text style={[text.body, { color: palette.muted, textAlign: "center", maxWidth: 280 }]}>
            {copy("audioOnly")}
          </Text>
        </View>
        <MicCard calls={calls} copy={copy} />
        <Controls calls={calls} phase={phase} copy={copy} bottom={bottom} />
      </>
    );
  const reconnect = calls.reconnectDetail,
    left = reconnectSecondsLeft(reconnect, now);
  if (phase === "reconnecting" && !ios) {
    const counter = call?.reconnect;
    return (
      <>
        {header}
        <View
          accessibilityLiveRegion="polite"
          style={[
            roles.row,
            {
              alignItems: "flex-start",
              margin: 16,
              padding: 14,
              gap: 12,
              borderRadius: 12,
              backgroundColor: palette.warningSoft,
            },
          ]}
        >
          <SupportIcon name="wifi" size={20} color={palette.warning} style={{ marginTop: 1 }} />
          <View style={[roles.fill, { gap: 2 }]}>
            <Text style={[text.body, { color: palette.fg, fontWeight: "600" }]}>
              {reconnectTitle(reconnect, copy)}
            </Text>
            <Text style={[text.body, { color: palette.fg2 }]}>
              {left !== undefined
                ? `${copy("tryingFor", left)} ${copy("stillOnLine", person)}`
                : counter && counter.max_attempts > 0
                  ? copy("reconnectBody", counter.attempt, counter.max_attempts, person)
                  : copy("stillOnLine", person)}
            </Text>
          </View>
        </View>
        <View style={{ alignItems: "center", gap: 8, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 20, opacity: 0.6 }}>
          <CallAvatar client={calls.client} participant={staff} size={72} speaking={false} />
          <Text style={[text.body, { color: palette.fg, fontWeight: "600" }]}>{leadName}</Text>
        </View>
        <Line />
        <Captions calls={calls} copy={copy} paused label={copy("liveCaptions")} />
        <View
          style={{
            gap: 10,
            paddingTop: 14,
            paddingHorizontal: 20,
            paddingBottom: bottom,
            borderTopWidth: 1,
            borderTopColor: palette.line,
          }}
        >
          <CallButton
            title={copy("continueInChat")}
            primary
            height={48}
            icon="conversation"
            onPress={() => {
              void calls.continueInChat();
            }}
          />
          <CallButton
            title={copy("endCall")}
            height={48}
            onPress={() => {
              void calls.hangUp();
            }}
          />
        </View>
      </>
    );
  }
  if (phase === "reconnecting") {
    const counter = call?.reconnect;
    return (
      <>
        {header}
        <View
          accessibilityLiveRegion="polite"
          style={{
            alignItems: "center",
            gap: 10,
            paddingTop: 28,
            paddingHorizontal: 24,
            paddingBottom: 22,
            borderBottomWidth: 1,
            borderBottomColor: palette.line,
          }}
        >
          <View
            style={[roles.center, { width: 60, height: 60, borderRadius: 30, backgroundColor: palette.warningSoft }]}
          >
            <SupportIcon name="wifi" size={26} color={palette.warning} />
          </View>
          <Text style={{ fontSize: 17, lineHeight: 24, fontWeight: "600", color: palette.fg, textAlign: "center" }}>
            {reconnectTitle(reconnect, copy)}
          </Text>
          <Text style={[text.small, { color: palette.muted, textAlign: "center" }]}>
            {`${
              left !== undefined
                ? copy("tryingFor", left)
                : copy("attempt", counter?.attempt ?? 1, counter?.max_attempts ?? 1)
            } ${copy("stillOnLine", person)}`}
          </Text>
          <CallButton
            title={copy("continueInChat")}
            icon="messages"
            style={{ marginTop: 4 }}
            onPress={() => {
              void calls.continueInChat();
            }}
          />
          <Text style={[text.cap, { color: palette.muted, textAlign: "center" }]}>{copy("chatStays")}</Text>
        </View>
        <Captions calls={calls} copy={copy} paused label={copy("liveCaptions")} />
        <Controls calls={calls} phase={phase} copy={copy} bottom={bottom} />
      </>
    );
  }
  const detail = [
    speaking ? copy("speaking") : undefined,
    staff && call?.answered_by === "ai" ? copy("fromAI") : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {header}
      {phase === "ringingPerson" ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            marginTop: 12,
            marginHorizontal: 16,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 10,
            backgroundColor: token.infoSoft,
          }}
        >
          <Text style={[text.small, { color: palette.fg }]}>
            <Text style={{ fontWeight: "600" }}>{copy("bringingPerson")}</Text>
            {` ${copy("bringingDetail")}`}
          </Text>
        </View>
      ) : null}
      {calls.sharing ? null : (
        <View
          accessible
          style={{
            alignItems: "center",
            gap: 8,
            paddingTop: 28,
            paddingHorizontal: 16,
            paddingBottom: 20,
            borderBottomWidth: 1,
            borderBottomColor: palette.line,
          }}
        >
          <CallAvatar client={calls.client} participant={staff} size={84} speaking={speaking} />
          <View style={[roles.row, { gap: 8 }]}>
            <Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: palette.fg }}>
              {leadName}
            </Text>
            {staff ? null : (
              <View
                style={[roles.center, { height: 20, paddingHorizontal: 8, borderRadius: 10, backgroundColor: palette.raised }]}
              >
                <Text style={{ fontSize: 11, fontWeight: "500", color: palette.fg }}>{t("ai")}</Text>
              </View>
            )}
          </View>
          {detail ? (
            <View style={[roles.row, { gap: 8 }]}>
              {speaking ? <Bars heights={[6, 12, 16, 9, 5]} color={palette.fg2} /> : null}
              <Text style={[text.cap, { color: palette.muted }]}>{detail}</Text>
            </View>
          ) : null}
        </View>
      )}
      {calls.sharing ? (
        <View style={{ borderBottomWidth: 1, borderBottomColor: palette.line }}>
          <View
            style={[
              roles.row,
              {
                gap: 8,
                paddingVertical: 10,
                paddingLeft: 16,
                paddingRight: 12,
                backgroundColor: token.successSoft,
              },
            ]}
          >
            <Dot color={palette.success} />
            <Text style={[text.small, roles.fill, { color: palette.fg }]}>{copy("sharing")}</Text>
            <CallButton
              title={copy("stopShare")}
              height={32}
              style={{ paddingHorizontal: 12 }}
              onPress={() => {
                void calls.toggleShare();
              }}
            />
          </View>
          <Text style={[text.cap, { color: palette.muted, paddingVertical: 14, paddingHorizontal: 16 }]}>
            {copy("shareDetail", staffCall ? firstName(staffCall.display_name) : brand)}
          </Text>
        </View>
      ) : null}
      {calls.captions ? (
        <Captions calls={calls} copy={copy} paused={false} label={copy("liveCaptions")} />
      ) : (
        <View style={roles.fill} />
      )}
      <Controls calls={calls} phase={phase} copy={copy} bottom={bottom} />
    </>
  );
}

function PanelHeader({
  subtitle,
  brand,
  logo,
  client,
  copy,
  closeLabel,
  onBack,
  onClose,
}: {
  subtitle: string;
  brand: string;
  logo?: string;
  client: StackshiftSupportClient;
  copy: Copy;
  closeLabel: string;
  onBack?: () => void;
  onClose: () => void;
}) {
  const palette = usePalette();
  const [failed, setFailed] = useState(false);
  const source = failed ? undefined : client.assetSource(logo);
  const icon = (name: SupportIconName, label: string, action: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={action}
      style={({ pressed }) => [
        roles.center,
        { width: 44, height: 44, borderRadius: 8, backgroundColor: pressed ? palette.raised : "transparent" },
      ]}
    >
      <SupportIcon name={name} size={18} color={palette.muted} />
    </Pressable>
  );
  return (
    <View
      style={[
        roles.row,
        {
          gap: 10,
          paddingTop: 14,
          paddingRight: 14,
          paddingBottom: 12,
          paddingLeft: 16,
          borderBottomWidth: 1,
          borderBottomColor: palette.line,
        },
      ]}
    >
      {onBack ? (
        icon("back", copy("backToChat"), onBack)
      ) : (
        <View
          accessible={false}
          style={[
            roles.center,
            { width: 32, height: 32, borderRadius: 10, overflow: "hidden", backgroundColor: palette.raised },
          ]}
        >
          {source ? (
            <Image
              source={source}
              onError={() => setFailed(true)}
              style={{ width: 32, height: 32 }}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <Text style={{ fontSize: 13, fontWeight: "600", color: palette.fg }}>
              {brand.slice(0, 1).toUpperCase()}
            </Text>
          )}
        </View>
      )}
      <View accessible style={roles.fill}>
        <Text numberOfLines={1} style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: palette.fg }}>
          {brand}
        </Text>
        <Text numberOfLines={1} style={[text.cap, { color: palette.muted }]}>
          {subtitle}
        </Text>
      </View>
      {icon("close", closeLabel, onClose)}
    </View>
  );
}

function Footer({
  row,
  bottom,
  children,
}: {
  row?: boolean;
  bottom: number;
  children: React.ReactNode;
}) {
  const palette = usePalette();
  return (
    <View
      style={[
        row ? roles.row : undefined,
        {
          gap: 12,
          paddingTop: 12,
          paddingHorizontal: 16,
          paddingBottom: Math.max(16, bottom),
          borderTopWidth: 1,
          borderTopColor: palette.line,
        },
      ]}
    >
      {children}
    </View>
  );
}

function callPeople(call: SupportCall, brand: string, copy: Copy) {
  const names: string[] = [];
  for (const participant of call.participants) {
    if (participant.kind === "contact") continue;
    const name = participant.kind === "ai" ? copy("assistantName", brand) : participant.display_name;
    if (!names.includes(name)) names.push(name);
  }
  if (names.length <= 1) return names[0] ?? brand;
  return `${names.slice(0, -1).join(", ")} ${copy("and")} ${names[names.length - 1]}`;
}

function Ended({
  calls,
  brand,
  language,
  bottom,
}: {
  calls: SupportCallController;
  brand: string;
  language: SupportLanguage;
  bottom: number;
}) {
  const palette = usePalette(),
    copy = supportCallCopy(language),
    t = supportCopy(language);
  const call = calls.call;
  const summary = calls.currentSummary;
  return (
    <>
      <PanelHeader
        client={calls.client}
        brand={brand}
        subtitle={copy("callEnded")}
        copy={copy}
        closeLabel={t("close")}
        onBack={() => calls.close()}
        onClose={() => calls.close()}
      />
      <ScrollView style={roles.fill} contentContainerStyle={{ paddingVertical: 20, paddingHorizontal: 16, gap: 16 }}>
        <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
          <Text accessibilityRole="header" style={[text.h2, { color: palette.fg }]}>
            {copy("callEnded")}
          </Text>
          {call ? (
            <Text style={[text.small, { color: palette.muted }]}>
              {copy("endedWith", callDuration(call.duration_seconds), callPeople(call, brand, copy))}
            </Text>
          ) : null}
        </View>
        {summary && (summary.status !== "none" || call?.transcript_available) ? (
          <View
            style={{
              padding: 14,
              gap: 8,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: palette.line,
              backgroundColor: palette.surface,
            }}
          >
            <Text style={[text.body, { color: palette.fg, fontWeight: "600" }]}>{copy("summary")}</Text>
            {summary.status === "pending" ? (
              <Text style={[text.body, { color: palette.muted }]}>{copy("summaryPending")}</Text>
            ) : null}
            {summary.bullets.map((bullet, index) => (
              <View key={index} style={[roles.row, { alignItems: "flex-start", gap: 8 }]}>
                <Text accessible={false} style={[text.body, { color: palette.fg2 }]}>
                  •
                </Text>
                <Text style={[text.body, roles.fill, { color: palette.fg2 }]}>{bullet}</Text>
              </View>
            ))}
            {call?.transcript_available ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void calls.showTranscript();
                }}
              >
                <Text style={[text.small, { color: palette.accentText, fontWeight: "500" }]}>
                  {copy("readTranscript")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {calls.transcriptShown ? (
          <View>
            <Text style={[text.body, { color: palette.fg, fontWeight: "600", paddingBottom: 4 }]}>
              {copy("transcript")}
            </Text>
            {calls.segments
              .filter((segment) => segment.text)
              .map((segment) => (
                <CaptionRow key={segment.id} label={speakerLabel(segment.speaker, copy)}>
                  <Text style={[text.body, { color: palette.fg2 }]}>{segment.text}</Text>
                </CaptionRow>
              ))}
          </View>
        ) : null}
        <View style={[roles.row, { gap: 8 }]}>
          <SupportIcon name={call?.recording.active ? "record" : "lock"} size={16} color={palette.muted} />
          <Text style={[text.cap, roles.fill, { color: palette.muted }]}>
            {call?.recording.active
              ? copy("recordedEnded", call.recording.retention_days)
              : copy("notRecordedEnded")}
          </Text>
        </View>
        <View style={{ gap: 8 }}>
          {calls.rated !== undefined ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[text.body, { color: palette.fg, fontWeight: "500" }]}
            >
              {copy("thanks")}
            </Text>
          ) : (
            <>
              <Text style={[text.body, { color: palette.fg, fontWeight: "500" }]}>{copy("didHelp")}</Text>
              <View style={[roles.row, { gap: 8 }]}>
                <CallButton
                  title={copy("yes")}
                  style={roles.fill}
                  onPress={() => {
                    void calls.rate(true);
                  }}
                />
                <CallButton
                  title={copy("no")}
                  style={roles.fill}
                  onPress={() => {
                    void calls.rate(false);
                  }}
                />
              </View>
            </>
          )}
        </View>
      </ScrollView>
      <Footer bottom={bottom}>
        <CallButton title={copy("backToChat")} primary onPress={() => calls.close()} />
      </Footer>
    </>
  );
}

function Dropped({
  calls,
  brand,
  language,
  bottom,
}: {
  calls: SupportCallController;
  brand: string;
  language: SupportLanguage;
  bottom: number;
}) {
  const palette = usePalette(),
    copy = supportCallCopy(language),
    t = supportCopy(language);
  const call = calls.call;
  const staff = callStaff(call);
  const person = staff ? firstName(staff.display_name) : copy("assistantName", brand);
  const summary = calls.currentSummary;
  return (
    <>
      <PanelHeader
        client={calls.client}
        brand={brand}
        subtitle={copy("backToChat")}
        copy={copy}
        closeLabel={t("close")}
        onClose={() => calls.close()}
      />
      <ScrollView style={roles.fill} contentContainerStyle={{ padding: 16, gap: 10 }}>
        <View
          accessible
          accessibilityLiveRegion="polite"
          style={[
            roles.row,
            { alignItems: "flex-start", gap: 10, padding: 12, borderRadius: 10, backgroundColor: palette.warningSoft },
          ]}
        >
          <SupportIcon name="offline" size={18} color={palette.warning} />
          <Text style={[text.small, roles.fill, { color: palette.fg }]}>
            {`${copy("dropped", call?.reconnect?.max_attempts ?? call?.reconnect?.attempt ?? 1)} ${copy("stillHere", person)}`}
          </Text>
        </View>
        {summary?.bullets.length ? (
          <View
            style={{
              gap: 4,
              padding: 12,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: palette.line,
              backgroundColor: palette.surface,
            }}
          >
            <Text style={[text.small, { color: palette.fg, fontWeight: "600" }]}>{copy("soFar")}</Text>
            <Text style={[text.small, { color: palette.fg2 }]}>{summary.bullets.join(" ")}</Text>
          </View>
        ) : null}
      </ScrollView>
      <Footer row bottom={bottom}>
        <CallButton title={copy("callAgain")} style={roles.fill} onPress={() => calls.callAgain()} />
        <CallButton title={copy("reply")} primary style={roles.fill} onPress={() => calls.close()} />
      </Footer>
    </>
  );
}

function bookedTitle(
  calls: SupportCallController,
  booked: SupportCallback,
  copy: Copy,
  language: SupportLanguage,
) {
  if (booked.kind !== "slot") return copy("bookedAsap");
  const label =
    calls.slots?.slots.find((slot) => slot.starts_at === booked.scheduled_for)?.label ??
    (booked.scheduled_for
      ? new Date(booked.scheduled_for).toLocaleTimeString(supportDateLocale(language), {
          hour: "numeric",
          minute: "2-digit",
        })
      : "");
  return copy("bookedAt", label);
}

function RadioCard({
  selected,
  children,
}: {
  selected: boolean;
  children: React.ReactNode;
}) {
  const palette = usePalette(),
    token = tokens(palette);
  return (
    <View
      style={[
        roles.row,
        {
          alignItems: "flex-start",
          gap: 10,
          padding: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: selected ? palette.fg : palette.line,
          backgroundColor: selected ? palette.raised : "transparent",
        },
      ]}
    >
      <View
        style={{
          width: 16,
          height: 16,
          marginTop: 3,
          marginHorizontal: 1,
          borderRadius: 8,
          borderWidth: selected ? 5 : 1,
          borderColor: selected ? palette.accentText : token.control,
        }}
      />
      <View style={[roles.fill, { gap: 2 }]}>{children}</View>
    </View>
  );
}

function Callback({
  calls,
  brand,
  language,
  bottom,
}: {
  calls: SupportCallController;
  brand: string;
  language: SupportLanguage;
  bottom: number;
}) {
  const palette = usePalette(),
    token = tokens(palette),
    copy = supportCallCopy(language),
    t = supportCopy(language);
  const booked = calls.callback;
  const options = calls.availability?.callback;
  const slots = calls.slots?.slots ?? [];
  const position = booked?.queue_position ?? calls.slots?.queue_position;
  return (
    <>
      <PanelHeader
        client={calls.client}
        brand={brand}
        subtitle={copy("nobodyFree")}
        copy={copy}
        closeLabel={t("close")}
        onClose={() => calls.close()}
      />
      <ScrollView style={roles.fill} contentContainerStyle={{ padding: 16, gap: 14 }}>
        {calls.call?.callback_offered ? (
          <Text style={[text.body, { color: palette.fg2 }]}>
            {copy("rangTeam", brand, calls.availability?.ring_seconds ?? 45)}
          </Text>
        ) : null}
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {options?.asap !== false ? (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: booked?.kind === "asap", disabled: Boolean(booked) || calls.busy }}
              disabled={Boolean(booked) || calls.busy}
              onPress={() => {
                void calls.book();
              }}
            >
              <RadioCard selected={booked?.kind === "asap"}>
                <Text style={[text.body, { color: palette.fg, fontWeight: "500" }]}>{copy("ringWhenFree")}</Text>
                {position != null ? (
                  <Text style={[text.cap, { color: palette.muted }]}>
                    {copy("inLine", callOrdinal(position, language))}
                  </Text>
                ) : null}
              </RadioCard>
            </Pressable>
          ) : null}
          {options?.slots !== false ? (
            <RadioCard selected={booked?.kind === "slot"}>
              <Text style={[text.body, { color: palette.fg, fontWeight: "500" }]}>{copy("pickTime")}</Text>
              {slots.length ? (
                <>
                  <View style={[roles.row, { flexWrap: "wrap", gap: 6, paddingTop: 8 }]}>
                    {slots.map((slot) => {
                      const chosen = booked?.scheduled_for === slot.starts_at;
                      return (
                        <Pressable
                          key={slot.starts_at}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: chosen, disabled: Boolean(booked) || calls.busy }}
                          disabled={Boolean(booked) || calls.busy}
                          onPress={() => {
                            void calls.book(slot);
                          }}
                          style={[
                            roles.center,
                            {
                              height: 32,
                              paddingHorizontal: 10,
                              borderRadius: 10,
                              borderWidth: chosen ? 0 : 1,
                              borderColor: palette.strong,
                              backgroundColor: chosen ? palette.accent : palette.raised,
                            },
                          ]}
                        >
                          <Text
                            style={[text.small, { fontWeight: "500", color: chosen ? palette.onAccent : palette.fg }]}
                          >
                            {slot.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {calls.slots?.timezone ? (
                    <Text style={[text.cap, { color: palette.muted, paddingTop: 4 }]}>
                      {copy("slotsNote", calls.slots.timezone)}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={[text.cap, { color: palette.muted }]}>{copy("noSlots")}</Text>
              )}
            </RadioCard>
          ) : null}
        </View>
        {booked ? (
          <View
            accessible
            accessibilityLiveRegion="polite"
            style={{ gap: 6, padding: 14, borderRadius: 12, backgroundColor: token.successSoft }}
          >
            <View style={[roles.row, { gap: 8 }]}>
              <SupportIcon name="check" size={16} color={palette.success} />
              <Text style={[text.body, roles.fill, { color: palette.fg, fontWeight: "600" }]}>
                {bookedTitle(calls, booked, copy, language)}
              </Text>
            </View>
            {booked.reminder_email ? (
              <Text style={[text.small, { color: palette.fg2 }]}>{copy("reminderEmail")}</Text>
            ) : null}
            <Text style={[text.small, { color: palette.fg2 }]}>{copy("meanwhile")}</Text>
          </View>
        ) : null}
      </ScrollView>
      {booked ? (
        <Footer bottom={bottom}>
          <CallButton
            title={copy("cancelCallback")}
            busy={calls.busy}
            onPress={() => {
              void calls.cancelCallback();
            }}
          />
        </Footer>
      ) : null}
    </>
  );
}

function Sheet({
  children,
  onDismiss,
  radius = 24,
  dim,
}: {
  children: React.ReactNode;
  onDismiss?: () => void;
  radius?: number;
  dim?: string;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const start = radius === 20;
  return (
    <View
      accessibilityViewIsModal
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "flex-end" }}
    >
      <Pressable
        accessible={false}
        onPress={onDismiss}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: dim ?? palette.bg,
          opacity: dim ? 1 : 0.65,
        }}
      />
      <View
        style={{
          gap: 14,
          paddingTop: start ? 20 : 24,
          paddingHorizontal: start ? 16 : 20,
          paddingBottom: start ? Math.max(16, insets.bottom) : Math.max(40, insets.bottom + 16),
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
          borderWidth: 1,
          borderBottomWidth: 0,
          borderColor: palette.strong,
          backgroundColor: palette.surface,
        }}
      >
        {children}
      </View>
    </View>
  );
}

function SheetBody({
  icon,
  tint,
  soft,
  title,
  detail,
}: {
  icon: SupportIconName;
  tint: string;
  soft: string;
  title: string;
  detail: string;
}) {
  const palette = usePalette();
  return (
    <>
      <View style={[roles.center, { width: 48, height: 48, borderRadius: 24, backgroundColor: soft }]}>
        <SupportIcon name={icon} size={22} color={tint} />
      </View>
      <Text accessibilityRole="header" style={[text.title, { color: palette.fg }]}>
        {title}
      </Text>
      <Text style={[text.body, { color: palette.fg2 }]}>{detail}</Text>
    </>
  );
}

function StartCard({
  calls,
  brand,
  language,
}: {
  calls: SupportCallController;
  brand: string;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    copy = supportCallCopy(language);
  const availability = calls.availability;
  const info = (icon: SupportIconName, label: string) => (
    <View style={[roles.row, { gap: 10 }]}>
      <SupportIcon name={icon} size={16} color={palette.muted} />
      <Text style={[text.small, roles.fill, { color: palette.muted }]}>{label}</Text>
    </View>
  );
  return (
    <Sheet radius={20} dim="rgba(0,0,0,0.5)" onDismiss={() => calls.close()}>
      <Text accessibilityRole="header" style={[text.h2, { color: palette.fg }]}>
        {copy("callTitle", brand)}
      </Text>
      <Text style={[text.body, { color: palette.fg2 }]}>
        {availability?.answered_by === "ai"
          ? copy("answeredByAI", brand)
          : copy("answeredByTeam", availability?.ring_seconds ?? 45)}
      </Text>
      <View style={{ gap: 8 }}>
        {info("clock", availability?.open_until_label ?? copy("openNow"))}
        {info("mic", copy("micUse"))}
        {info("record", availability?.recording.enabled ? copy("recorded") : copy("notRecorded"))}
      </View>
      {calls.failed ? (
        <Text accessibilityLiveRegion="polite" style={[text.small, { color: palette.danger }]}>
          {copy("startFailed")}
        </Text>
      ) : null}
      <CallButton
        title={copy("startVoice")}
        primary
        icon="phone"
        busy={calls.busy}
        onPress={() => {
          void calls.confirmStart();
        }}
      />
      <CallButton title={copy("keepChatting")} onPress={() => calls.close()} />
    </Sheet>
  );
}

function NoticeSheet({
  calls,
  phase,
  brand,
  appName,
  language,
}: {
  calls: SupportCallController;
  phase: SupportCallPhase;
  brand: string;
  appName: string;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    token = tokens(palette),
    copy = supportCallCopy(language);
  const close = () => calls.close();
  const button = (key: SupportCallTextKey, primary: boolean, onPress: () => void, busy?: boolean) => (
    <CallButton title={copy(key)} primary={primary} height={48} busy={busy} onPress={onPress} />
  );
  const body = (() => {
    switch (phase) {
      case "recordingNotice":
        return (
          <>
            <SheetBody
              icon="record"
              tint={palette.danger}
              soft={token.dangerSoft}
              title={copy("recorded")}
              detail={copy("recordedDetail", brand, calls.availability?.recording.retention_days ?? 0)}
            />
            {button("continueLabel", true, () => void calls.confirmStart(), calls.busy)}
            {button("chatInstead", false, close)}
          </>
        );
      case "micBlocked":
        return (
          <>
            <SheetBody
              icon="micOff"
              tint={palette.warning}
              soft={palette.warningSoft}
              title={copy("micBlockedTitle", appName)}
              detail={copy("micBlockedDetail", brand, appName)}
            />
            {button("openSettings", true, () => void Linking.openSettings())}
            {button("typeInstead", false, close)}
          </>
        );
      case "activeElsewhere":
        return (
          <>
            <SheetBody
              icon="window"
              tint={palette.fg2}
              soft={palette.raised}
              title={copy("elsewhereTitle")}
              detail={copy("elsewhereDetail", brand)}
            />
            {button("moveHere", true, () => void calls.moveHere(), calls.busy)}
            {button("stayInChat", false, close)}
          </>
        );
      case "closed": {
        const hours = calls.availability?.hours_label;
        const options = calls.availability?.callback;
        return (
          <>
            <SheetBody
              icon="moon"
              tint={palette.fg2}
              soft={palette.raised}
              title={copy("closedTitle")}
              detail={hours ? copy("closedHours", hours) : copy("closedDetail")}
            />
            {button("chatNow", true, close)}
            {options?.asap || options?.slots
              ? button("bookCall", false, () => void calls.offerCallback())
              : null}
          </>
        );
      }
      case "signInRequired":
        return (
          <>
            <SheetBody
              icon="lock"
              tint={palette.fg2}
              soft={palette.raised}
              title={copy("signInTitle")}
              detail={copy("signInDetail", brand, brand)}
            />
            {button("keepChatting", true, close)}
          </>
        );
      case "rateLimited":
        return (
          <>
            <SheetBody
              icon="clock"
              tint={palette.fg2}
              soft={palette.raised}
              title={copy("rateLimitedTitle")}
              detail={copy("rateLimited", callWait(calls.rateLimitMinutes, language))}
            />
            {button("keepChatting", true, close)}
          </>
        );
      default:
        return (
          <>
            <SheetBody
              icon="pause"
              tint={palette.fg2}
              soft={palette.raised}
              title={copy("unavailableTitle")}
              detail={copy("unavailableDetail")}
            />
            {button("chatNow", true, close)}
          </>
        );
    }
  })();
  return <Sheet>{body}</Sheet>;
}

function SilenceSheet({ calls, language }: { calls: SupportCallController; language: SupportLanguage }) {
  const palette = usePalette(),
    copy = supportCallCopy(language);
  return (
    <Sheet>
      <View accessibilityLiveRegion="assertive" style={{ gap: 14 }}>
        <SheetBody
          icon="help"
          tint={palette.warning}
          soft={palette.warningSoft}
          title={copy("stillThere")}
          detail={copy("silenceDetail", calls.silenceSecondsLeft ?? 0)}
        />
      </View>
      <CallButton
        title={copy("stayOnCall")}
        primary
        height={48}
        onPress={() => {
          void calls.stillHere();
        }}
      />
      <CallButton
        title={copy("endCall")}
        height={48}
        onPress={() => {
          void calls.hangUp();
        }}
      />
    </Sheet>
  );
}

function CallScreen({
  calls,
  phase,
  brand,
  language,
}: {
  calls: SupportCallController;
  phase: SupportCallPhase;
  brand: string;
  language: SupportLanguage;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(34, insets.bottom + 14);
  return (
    <View style={[roles.fill, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
      {phase === "ended" ? (
        <Ended calls={calls} brand={brand} language={language} bottom={insets.bottom} />
      ) : phase === "dropped" ? (
        <Dropped calls={calls} brand={brand} language={language} bottom={insets.bottom} />
      ) : phase === "callbackOffer" || phase === "callbackBooked" ? (
        <Callback calls={calls} brand={brand} language={language} bottom={insets.bottom} />
      ) : (
        <LiveCall calls={calls} phase={phase} brand={brand} language={language} bottom={bottom} />
      )}
      {calls.silenceSecondsLeft !== undefined && phaseIsLive(phase) ? (
        <SilenceSheet calls={calls} language={language} />
      ) : null}
    </View>
  );
}

export function SupportCallLayer({
  client,
  conversationId,
  brand,
  appName,
  language,
}: {
  client: StackshiftSupportClient;
  conversationId?: string;
  brand: string;
  appName?: string;
  language: SupportLanguage;
}) {
  const calls = useCallController(client);
  const supported = calls.supported;
  useEffect(() => {
    if (supported && conversationId) void calls.prepare(conversationId);
  }, [calls, supported, conversationId]);
  if (!supported || !conversationId) return null;
  const phase = calls.phase;
  const here = calls.presented && calls.conversationId === conversationId;
  const full = fullScreenPhases.has(phase);
  return (
    <>
      {here && !full && phase !== "hidden" ? (
        phase === "start" ? (
          <StartCard calls={calls} brand={brand} language={language} />
        ) : (
          <NoticeSheet
            calls={calls}
            phase={phase}
            brand={brand}
            appName={appName ?? brand}
            language={language}
          />
        )
      ) : null}
      <Modal
        visible={here && full}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {
          if (callIsLive(calls.call)) calls.minimise();
          else calls.close();
        }}
      >
        <SafeAreaProvider>
          <CallScreen calls={calls} phase={phase} brand={brand} language={language} />
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

export function SupportCallHeaderButton({
  client,
  conversationId,
  language,
}: {
  client: StackshiftSupportClient;
  conversationId?: string;
  language: SupportLanguage;
}) {
  const calls = useCallController(client),
    palette = usePalette();
  if (!conversationId || !calls.buttonVisible(conversationId)) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={supportCallCopy(language)("startCall")}
      onPress={() => calls.tapCall(conversationId)}
      style={({ pressed }) => [
        roles.center,
        {
          width: 44,
          height: 44,
          borderRadius: 8,
          backgroundColor: palette.raised,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <SupportIcon name="phone" size={18} color={palette.fg} />
    </Pressable>
  );
}

export function SupportCallStrip({
  client,
  conversationId,
  brand,
  language,
}: {
  client: StackshiftSupportClient;
  conversationId?: string;
  brand: string;
  language: SupportLanguage;
}) {
  const calls = useCallController(client),
    palette = usePalette(),
    copy = supportCallCopy(language);
  const call = calls.call;
  const visible = calls.supported && calls.stripVisible && call?.conversation_id === conversationId;
  const now = useNow(visible);
  if (!visible || !call) return null;
  const staff = callStaff(call);
  const name = staff ? firstName(staff.display_name) : copy("assistantName", brand);
  return (
    <View
      style={[
        roles.row,
        {
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 16,
          backgroundColor: palette.surface,
          borderBottomWidth: 1,
          borderBottomColor: palette.line,
        },
      ]}
    >
      <View
        accessible={false}
        style={[
          roles.center,
          {
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: staff ? avatarTint(staff.display_name).background : palette.raised,
          },
        ]}
      >
        <Text
          style={{
            fontSize: 11,
            fontWeight: "600",
            color: staff ? avatarTint(staff.display_name).color : palette.fg,
          }}
        >
          {staff ? initials(staff.display_name) : brand.slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy("callInProgress")}
        accessibilityValue={{ text: copy("onCallWith", name) }}
        onPress={() => calls.restore()}
        style={roles.fill}
      >
        <View style={[roles.row, { gap: 8 }]}>
          <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: palette.fg }}>
            {copy("onCallWith", name)}
          </Text>
          {calls.speaking(staff?.id ?? callAI(call)?.id) ? (
            <Bars heights={[5, 10, 14, 8]} color={palette.fg2} />
          ) : null}
        </View>
        <Text style={[text.cap, { color: palette.muted }]}>
          {copy("tapToOpen", callClock(elapsed(call, now)))}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={calls.muted ? copy("unmute") : copy("mute")}
        onPress={() => calls.setMuted(!calls.muted)}
        style={[roles.center, { width: 44, height: 44 }]}
      >
        <SupportIcon name={calls.muted ? "micOff" : "mic"} size={18} color={palette.fg} />
      </Pressable>
      <EndButton
        label={copy("endCall")}
        width={44}
        height={36}
        onPress={() => {
          void calls.hangUp();
        }}
      />
    </View>
  );
}
