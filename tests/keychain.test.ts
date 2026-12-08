import assert from "node:assert/strict";
import { mock, test } from "node:test";

const items = new Map<string, string>();
const options: unknown[] = [];
mock.module("react-native-keychain", {
  namedExports: {
    ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: "after-first-unlock" },
    STORAGE_TYPE: { AES_GCM_NO_AUTH: "aes-gcm" },
    getGenericPassword: async ({ service }: { service: string }) =>
      items.has(service)
        ? { service, username: "session", password: items.get(service) }
        : false,
    setGenericPassword: async (
      _: string,
      password: string,
      value: { service: string },
    ) => {
      options.push(value);
      items.set(value.service, password);
      return { service: value.service, storage: "aes-gcm" };
    },
    resetGenericPassword: async ({ service }: { service: string }) =>
      items.delete(service),
  },
});
const { SupportKeychainSessionStorage } = await import("../src/session-storage");

test("keychain storage keeps one device-only item per session key", async () => {
  const storage = new SupportKeychainSessionStorage();
  await storage.write("k", "value");
  assert.equal(await storage.read("k"), "value");
  assert.deepEqual(options, [
    {
      service: "k",
      accessible: "after-first-unlock",
      storage: "aes-gcm",
    },
  ]);
  await storage.delete("k");
  assert.equal(await storage.read("k"), undefined);
});
