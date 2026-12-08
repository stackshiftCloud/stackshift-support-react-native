import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { client, json } from "./fixture";

const removed: string[] = [],
  saved: unknown[] = [];
let oversized = false;
mock.module("@react-native-documents/picker", {
  namedExports: {
    errorCodes: { OPERATION_CANCELED: "cancelled" },
    isErrorWithCode: () => false,
    pick: async () => [
      {
        name: "receipt.txt",
        type: "text/plain",
        size: oversized ? 11 * 1024 * 1024 : 7,
        uri: "file:///user/receipt.txt",
      },
    ],
    keepLocalCopy: async () => [
      { status: "success", localUri: "file:///cache/owned-receipt.txt" },
    ],
    saveDocuments: async (options: unknown) => {
      saved.push(options);
      return [{ error: null }];
    },
  },
});
mock.module("react-native-file-access", {
  namedExports: {
    Dirs: { CacheDir: "/cache" },
    FileSystem: {
      stat: async () => ({ size: 7 }),
      hash: async () => "a".repeat(64),
      mkdir: async () => {},
      writeFile: async () => {},
      unlink: async (path: string) => {
        removed.push(path);
      },
    },
  },
});
const uploads: FakeXHR[] = [];
class FakeXHR {
  upload: {
    onprogress?: (event: {
      lengthComputable: boolean;
      loaded: number;
      total: number;
    }) => void;
  } = {};
  headers: Record<string, string> = {};
  status = 200;
  timeout = 0;
  withCredentials = true;
  onload?: () => void;
  onabort?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  method?: string;
  url?: string;
  body?: unknown;
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  send(body: unknown) {
    this.body = body;
    uploads.push(this);
    this.upload.onprogress?.({ lengthComputable: true, loaded: 7, total: 7 });
    queueMicrotask(() => this.onload?.());
  }
  abort() {
    this.onabort?.();
  }
}
Object.assign(globalThis, { XMLHttpRequest: FakeXHR });
const { pickAndUpload, saveAttachment } = await import("../src/files");

test("native file flow checks checksum, omits bearer on object upload and cleans owned cache", async () => {
  const calls: string[] = [],
    progress: number[] = [];
  const sdk = client(async (url, options) => {
    calls.push(`${options.method} ${url.pathname}`);
    if (url.pathname.endsWith("/attachments")) {
      const body = JSON.parse(String(options.body));
      assert.equal(body.sha256, "a".repeat(64));
      assert.equal(body.byte_size, 7);
      return json({
        id: "file",
        upload: {
          url: "https://objects.example.test/upload",
          method: "PUT",
          headers: {
            Authorization: ["must-not-forward"],
            "Content-Type": ["text/plain"],
          },
        },
      });
    }
    if (url.pathname.endsWith("/complete")) return json({});
    return json({
      id: "file",
      filename: "receipt.txt",
      state: "scanning",
      byte_size: 7,
      declared_content_type: "text/plain",
    });
  });
  const file = await pickAndUpload(sdk, new AbortController().signal, (value) =>
    progress.push(value),
  );
  assert.equal(file.state, "scanning");
  assert.equal(progress.at(-1), 1);
  assert.equal(uploads[0].headers.Authorization, undefined);
  assert.equal(uploads[0].withCredentials, false);
  assert.deepEqual(uploads[0].body, { uri: "file:///cache/owned-receipt.txt" });
  assert.deepEqual(calls, [
    "POST /support/native/v1/attachments",
    "POST /support/native/v1/attachments/file/complete",
    "GET /support/native/v1/attachments/file/status",
  ]);
  assert.ok(removed.includes("/cache/owned-receipt.txt"));
  sdk.destroy();
});
test("oversized files fail before any API request", async () => {
  oversized = true;
  const sdk = client(async () => {
    throw new Error("must not request");
  });
  await assert.rejects(
    pickAndUpload(sdk, new AbortController().signal, () => {}),
    /invalid_attachment/,
  );
  oversized = false;
  sdk.destroy();
});
test("download authenticates API, sanitizes filename, exports via native save dialog and cleans cache", async () => {
  const sdk = client(async (_, options) => {
    assert.equal(
      new Headers(options.headers).get("Authorization"),
      "Bearer access",
    );
    return new Response("receipt");
  });
  await saveAttachment(
    sdk,
    {
      id: "file",
      filename: "../receipt.txt",
      state: "ready",
      byte_size: 7,
      declared_content_type: "text/plain",
    },
    new AbortController().signal,
  );
  assert.equal((saved[0] as { fileName: string }).fileName, "receipt.txt");
  assert.ok(removed.some((path) => path.startsWith("/cache/stackshift-")));
  sdk.destroy();
});
