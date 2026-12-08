import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type GestureResponderEvent } from "react-native";
import {
  AudioContext,
  AudioManager,
  decodeAudioData,
  type AudioBuffer,
  type AudioBufferSourceNode,
} from "react-native-audio-api";
import type { StackshiftSupportClient, SupportAttachment } from "./client";
import { formatSupportText, supportCopy, type SupportLanguage } from "./copy";
import { SupportIcon } from "./support-icon";
import { roles, usePalette } from "./ui";
import { voiceBarCount, voiceClock, waveformBars } from "./voice";

let sharedContext: AudioContext | undefined;
let stopActive: (() => void) | undefined;
const context = () => (sharedContext ??= new AudioContext());

export function VoiceNote({
  client,
  file,
  language,
}: {
  client: StackshiftSupportClient;
  file: SupportAttachment;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const [audio, setAudio] = useState<{ buffer: AudioBuffer; bars: number[] }>();
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [width, setWidth] = useState(0);
  const playback = useRef<{
    source?: AudioBufferSourceNode;
    startedAt: number;
    offset: number;
    timer?: ReturnType<typeof setInterval>;
  }>({ startedAt: 0, offset: 0 });
  useEffect(() => {
    const operation = new AbortController();
    void (async () => {
      try {
        const bytes = await client.downloadAttachment(file.id, operation.signal);
        if (operation.signal.aborted) return;
        const buffer = await decodeAudioData(bytes);
        if (operation.signal.aborted) return;
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
          buffer.getChannelData(index),
        );
        setAudio({ buffer, bars: waveformBars(channels) });
      } catch {
        return;
      }
    })();
    return () => {
      operation.abort();
      halt();
    };
  }, [client, file.id]);
  const duration = audio?.buffer.duration ?? 0;
  function halt() {
    const current = playback.current;
    clearInterval(current.timer);
    current.timer = undefined;
    const source = current.source;
    if (!source) return;
    current.source = undefined;
    if (stopActive === pause) stopActive = undefined;
    source.onended = null;
    try {
      source.stop();
    } catch (error) {
      void error;
    }
  }
  function elapsed() {
    const current = playback.current;
    return current.source
      ? Math.min(duration, context().currentTime - current.startedAt)
      : current.offset;
  }
  function pause() {
    playback.current.offset = elapsed();
    halt();
    setPlaying(false);
    setPosition(playback.current.offset);
  }
  async function play(from = playback.current.offset) {
    if (!audio) return;
    if (stopActive && stopActive !== pause) stopActive();
    halt();
    AudioManager.setSystemOptions({ ios: { category: "playback", mode: "spokenAudio" } });
    const audioContext = context();
    if (audioContext.state === "suspended") await audioContext.resume();
    const offset = from >= duration ? 0 : Math.max(0, from);
    const source = audioContext.createBufferSource();
    source.buffer = audio.buffer;
    source.connect(audioContext.destination);
    source.onended = () => {
      if (playback.current.source !== source) return;
      halt();
      playback.current.offset = 0;
      setPlaying(false);
      setPosition(0);
    };
    const current = playback.current;
    current.source = source;
    current.offset = offset;
    current.startedAt = audioContext.currentTime - offset;
    source.start(0, offset);
    stopActive = pause;
    current.timer = setInterval(() => setPosition(elapsed()), 100);
    setPosition(offset);
    setPlaying(true);
  }
  function seek(to: number) {
    if (!audio) return;
    const target = Math.min(duration, Math.max(0, to));
    playback.current.offset = target;
    setPosition(target);
    if (playing) void play(target);
  }
  const fromTouch = (event: GestureResponderEvent) =>
    width > 0 ? seek((event.nativeEvent.locationX / width) * duration) : undefined;
  const progress = duration > 0 ? position / duration : 0;
  const started = playing || position > 0;
  const bars = audio?.bars ?? Array.from({ length: voiceBarCount }, () => 4);
  return (
    <View style={[roles.row, { gap: 10 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(playing ? "pauseVoice" : "playVoice")}
        accessibilityState={{ disabled: !audio }}
        disabled={!audio}
        hitSlop={6}
        onPress={() => (playing ? pause() : void play())}
        style={({ pressed }) => [
          roles.center,
          {
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: palette.fg,
            opacity: pressed ? 0.75 : 1,
          },
        ]}
      >
        <SupportIcon name={playing ? "pauseFilled" : "playFilled"} size={14} color={palette.bg} />
      </Pressable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("voicePosition")}
        accessibilityValue={{
          text: formatSupportText(t("voiceProgress"), {
            elapsed: voiceClock(position),
            total: voiceClock(duration),
          }),
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) =>
          seek(position + (event.nativeEvent.actionName === "increment" ? 5 : -5))
        }
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => Boolean(audio)}
        onMoveShouldSetResponder={() => Boolean(audio)}
        onResponderTerminationRequest={() => false}
        onResponderGrant={fromTouch}
        onResponderMove={fromTouch}
        style={[roles.row, { gap: 2, height: 24, alignItems: "center" }]}
      >
        {bars.map((height, index) => (
          <View
            key={index}
            pointerEvents="none"
            style={{
              width: 3,
              height,
              borderRadius: 2,
              backgroundColor: palette.fg,
              opacity: started && (index + 0.5) / bars.length <= progress ? 0.9 : 0.4,
            }}
          />
        ))}
      </View>
      <Text style={{ fontSize: 12, lineHeight: 16, color: palette.fg2, fontVariant: ["tabular-nums"] }}>
        {voiceClock(started ? position : duration)}
      </Text>
    </View>
  );
}
