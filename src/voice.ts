import type { SupportAttachment } from "./models";

export const voiceLimitSeconds = 300;
export const voiceBarCount = 22;
export const voiceClock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
export const isVoiceNote = (file: SupportAttachment) =>
  (file.detected_content_type ?? file.declared_content_type)
    .toLowerCase()
    .startsWith("audio/");
export function waveformBars(
  channels: readonly ArrayLike<number>[],
  count = voiceBarCount,
) {
  const length = channels.reduce(
    (shortest, channel) => Math.min(shortest, channel.length),
    channels.length ? Infinity : 0,
  );
  const levels = Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * length) / count),
      end = Math.floor(((index + 1) * length) / count);
    let sum = 0;
    for (const channel of channels)
      for (let sample = start; sample < end; sample++)
        sum += channel[sample] * channel[sample];
    const samples = (end - start) * channels.length;
    return samples ? Math.sqrt(sum / samples) : 0;
  });
  const peak = Math.max(...levels);
  return levels.map((level) =>
    peak > 0 ? Math.round(4 + (level / peak) * 18) : 4,
  );
}
