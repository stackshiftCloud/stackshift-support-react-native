import {
  errorCodes,
  isErrorWithCode,
  keepLocalCopy,
  pick,
  saveDocuments,
} from "@react-native-documents/picker";
import { Dirs, FileSystem } from "react-native-file-access";
import { fromByteArray } from "base64-js";
import {
  StackshiftSupportClient,
  intentKey,
  SupportRequestError,
  type SupportAttachment,
} from "./client";
import { validateURL } from "./transport";
export const supportFileTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "text/plain",
  "video/mp4",
  "video/quicktime",
  "video/webm",
];
export const pickerCancelled = (error: unknown) =>
  isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED;
const pathFromURI = (uri: string) =>
  uri.startsWith("file://") ? decodeURIComponent(uri.slice(7)) : uri;
const safeName = (name: string) =>
  name
    .split(/[\\/]/)
    .at(-1)!
    .replace(/[\x00-\x1f]/g, "_") || "attachment";
export async function pickAndUpload(
  client: StackshiftSupportClient,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const epoch = client.generation;
  const [file] = await pick({
    type: supportFileTypes,
    allowMultiSelection: false,
    mode: "import",
  });
  client.assertGeneration(epoch);
  if (signal.aborted) throw new Error("Upload cancelled");
  if (
    !file.name ||
    !file.type ||
    !supportFileTypes.includes(file.type) ||
    !file.size ||
    file.size > 10 * 1024 * 1024
  )
    throw new SupportRequestError(422, "invalid_attachment");
  const [local] = await keepLocalCopy({
    destination: "cachesDirectory",
    files: [
      { uri: file.uri, fileName: `${intentKey()}-${safeName(file.name)}` },
    ],
  });
  if (local.status !== "success") throw new Error("Unable to read file");
  const path = pathFromURI(local.localUri);
  try {
    client.assertGeneration(epoch);
    const stat = await FileSystem.stat(path);
    if (stat.size <= 0 || stat.size > 10 * 1024 * 1024)
      throw new SupportRequestError(422, "invalid_attachment");
    const checksum = await FileSystem.hash(path, "SHA-256");
    client.assertGeneration(epoch);
    const reservation = await client.reserveAttachment(
      file.name,
      file.type,
      stat.size,
      checksum,
      signal,
    );
    client.assertGeneration(epoch);
    await uploadFile(
      reservation.upload,
      local.localUri,
      signal,
      progress,
      client.timeoutMs,
    );
    client.assertGeneration(epoch);
    await client.completeAttachment(reservation.id, signal);
    return await client.attachmentStatus(reservation.id, signal);
  } finally {
    await FileSystem.unlink(path).catch(() => undefined);
  }
}
const processingStates = ["reserved", "uploaded", "scanning"];
const pause = (milliseconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new Error("Upload cancelled"));
    const timer = setTimeout(done, milliseconds);
    function done() {
      signal.removeEventListener("abort", abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      reject(new Error("Upload cancelled"));
    }
    signal.addEventListener("abort", abort, { once: true });
  });
export async function readyAttachment(
  client: StackshiftSupportClient,
  id: string,
  signal: AbortSignal,
  { interval = 1500, timeout = 180_000 } = {},
) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const file = await client.attachmentStatus(id, signal);
    if (file.state === "ready") return file;
    if (!processingStates.includes(file.state) || Date.now() >= deadline)
      throw new SupportRequestError(422, "attachment_not_ready");
    await pause(interval, signal);
  }
}
export async function uploadVoiceNote(
  client: StackshiftSupportClient,
  path: string,
  signal: AbortSignal,
  options?: { interval?: number; timeout?: number },
) {
  const epoch = client.generation;
  const stat = await FileSystem.stat(path);
  if (stat.size <= 0 || stat.size > 20 * 1024 * 1024)
    throw new SupportRequestError(422, "invalid_attachment");
  const checksum = await FileSystem.hash(path, "SHA-256");
  client.assertGeneration(epoch);
  const reservation = await client.reserveAudio(
    safeName(path),
    "audio/mp4",
    stat.size,
    checksum,
    signal,
  );
  client.assertGeneration(epoch);
  await uploadFile(
    reservation.upload,
    `file://${encodeURI(path)}`,
    signal,
    () => {},
    client.timeoutMs,
  );
  client.assertGeneration(epoch);
  await client.completeAudio(reservation.id, signal);
  client.assertGeneration(epoch);
  return await readyAttachment(client, reservation.id, signal, options);
}
function uploadFile(
  upload: { url: string; method: string; headers: Record<string, string[]> },
  uri: string,
  signal: AbortSignal,
  progress: (value: number) => void,
  timeout: number,
) {
  validateURL(upload.url);
  if (upload.method !== "PUT" || signal.aborted)
    return Promise.reject(new Error("Invalid or cancelled upload"));
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    request.open("PUT", upload.url);
    request.timeout = timeout;
    request.withCredentials = false;
    for (const [key, values] of Object.entries(upload.headers)) {
      if (
        ["authorization", "cookie", "host", "content-length"].includes(
          key.toLowerCase(),
        )
      )
        continue;
      request.setRequestHeader(key, values.join(","));
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(event.loaded / event.total);
    };
    request.onload = () =>
      finish(
        request.status >= 200 && request.status < 300
          ? undefined
          : new SupportRequestError(request.status),
      );
    request.onerror = () => finish(new Error("Upload failed"));
    request.ontimeout = () => finish(new Error("Upload timed out"));
    request.onabort = () => finish(new Error("Upload cancelled"));
    signal.addEventListener("abort", abort, { once: true });
    // React Native's networking bridge streams a file URI as the request body.
    request.send({ uri } as unknown as XMLHttpRequestBodyInit);
  });
}
export async function saveAttachment(
  client: StackshiftSupportClient,
  file: SupportAttachment,
  signal: AbortSignal,
) {
  const epoch = client.generation;
  const directory = `${Dirs.CacheDir}/stackshift-${intentKey()}`;
  const path = `${directory}/${safeName(file.filename)}`;
  await FileSystem.mkdir(directory);
  try {
    client.assertGeneration(epoch);
    const bytes = await client.downloadAttachment(file.id, signal);
    client.assertGeneration(epoch);
    if (signal.aborted) throw new Error("Download cancelled");
    await FileSystem.writeFile(
      path,
      fromByteArray(new Uint8Array(bytes)),
      "base64",
    );
    client.assertGeneration(epoch);
    if (signal.aborted) throw new Error("Download cancelled");
    const result = await saveDocuments({
      sourceUris: [`file://${encodeURI(path)}`],
      fileName: safeName(file.filename),
      mimeType: file.detected_content_type ?? file.declared_content_type,
      copy: true,
    });
    if (result.some((item) => item.error))
      throw new Error("Unable to save attachment");
  } finally {
    await FileSystem.unlink(directory).catch(() => undefined);
  }
}
