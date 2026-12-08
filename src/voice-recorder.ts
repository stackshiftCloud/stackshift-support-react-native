import { useEffect, useRef, useState } from "react";
import {
  AudioManager,
  AudioRecorder,
  FileDirectory,
  FileFormat,
  FilePreset,
} from "react-native-audio-api";
import { FileSystem } from "react-native-file-access";
import { intentKey } from "./models";
import { voiceLimitSeconds } from "./voice";

const localPath = (value: string) =>
  value.startsWith("file://") ? decodeURIComponent(value.slice(7)) : value;
const discard = (path?: string) => {
  if (path) void FileSystem.unlink(path).catch(() => undefined);
};

export function useVoiceRecorder(onReady: (path: string) => void) {
  const ready = useRef(onReady);
  ready.current = onReady;
  const [state, setState] = useState<"idle" | "requesting" | "recording">(
    "idle",
  );
  const [seconds, setSeconds] = useState(0);
  const [file, setFile] = useState<string>();
  const [error, setError] = useState<"permission" | "capture">();
  const session = useRef(0);
  const resource = useRef<{
    recorder?: AudioRecorder;
    timer?: ReturnType<typeof setInterval>;
    file?: string;
  }>({});
  const release = () => {
    session.current++;
    const current = resource.current;
    clearInterval(current.timer);
    if (current.recorder)
      void current.recorder
        .stop()
        .then((result) => {
          if (result.status === "success") result.paths.forEach((path) => discard(localPath(path)));
        })
        .catch(() => undefined)
        .finally(() => void AudioManager.setAudioSessionActivity(false).catch(() => undefined));
    discard(current.file);
    resource.current = {};
  };
  useEffect(() => () => release(), []);
  const cancel = () => {
    release();
    setState("idle");
    setFile(undefined);
    setSeconds(0);
    setError(undefined);
  };
  const stop = async () => {
    const current = resource.current,
      recorder = current.recorder,
      generation = session.current;
    if (!recorder) return;
    clearInterval(current.timer);
    current.recorder = undefined;
    try {
      const result = await recorder.stop();
      await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
      if (generation !== session.current) return;
      setState("idle");
      const path = result.status === "success" ? result.paths[0] : undefined;
      if (!path) {
        setError("capture");
        return;
      }
      current.file = localPath(path);
      setFile(current.file);
      ready.current(current.file);
    } catch {
      if (generation === session.current) {
        setState("idle");
        setError("capture");
      }
    }
  };
  const start = async () => {
    cancel();
    const generation = session.current;
    setState("requesting");
    try {
      const permission = await AudioManager.requestRecordingPermissions();
      if (generation !== session.current) return;
      if (permission !== "Granted") {
        setState("idle");
        setError("permission");
        return;
      }
      AudioManager.setSystemOptions({
        ios: {
          category: "playAndRecord",
          mode: "default",
          options: ["defaultToSpeaker", "allowBluetoothHFP"],
        },
      });
      await AudioManager.setAudioSessionActivity(true);
      const recorder = new AudioRecorder();
      recorder.enableFileOutput({
        format: FileFormat.M4A,
        channelCount: 1,
        preset: { ...FilePreset.Medium, bitRate: 64000 },
        directory: FileDirectory.Cache,
        subDirectory: "StackshiftSupport",
        fileName: `voice-${intentKey()}`,
      });
      const result = await recorder.start();
      if (result.status !== "success") throw new Error(result.message);
      if (generation !== session.current) {
        resource.current.recorder = recorder;
        release();
        return;
      }
      const startedAt = Date.now();
      resource.current.recorder = recorder;
      resource.current.timer = setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        setSeconds(Math.min(voiceLimitSeconds, Math.floor(elapsed)));
        if (elapsed >= voiceLimitSeconds) void stop();
      }, 250);
      setSeconds(0);
      setState("recording");
    } catch {
      if (generation !== session.current) return;
      release();
      setState("idle");
      setError("capture");
    }
  };
  return {
    state,
    seconds,
    file,
    error,
    start,
    stop,
    cancel,
  };
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>;
