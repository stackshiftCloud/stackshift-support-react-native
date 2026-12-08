export interface SupportSessionStorage {
  read(key: string): Promise<string | undefined> | string | undefined;
  write(key: string, value: string): Promise<void> | void;
  delete(key: string): Promise<void> | void;
}

export class SupportMemorySessionStorage implements SupportSessionStorage {
  private values = new Map<string, string>();
  read(key: string) {
    return this.values.get(key);
  }
  write(key: string, value: string) {
    this.values.set(key, value);
  }
  delete(key: string) {
    this.values.delete(key);
  }
}

type Keychain = Pick<
  typeof import("react-native-keychain"),
  | "getGenericPassword"
  | "setGenericPassword"
  | "resetGenericPassword"
  | "ACCESSIBLE"
  | "STORAGE_TYPE"
>;
let keychainModule: Promise<Keychain | undefined> | undefined;

async function importKeychain(): Promise<Keychain | undefined> {
  try {
    const module = await import("react-native-keychain");
    const keychain: Keychain | undefined =
      typeof module.setGenericPassword === "function"
        ? module
        : (module.default as Keychain | undefined);
    return typeof keychain?.setGenericPassword === "function"
      ? keychain
      : undefined;
  } catch {
    return undefined;
  }
}

export class SupportKeychainSessionStorage implements SupportSessionStorage {
  private fallback = new SupportMemorySessionStorage();
  private load() {
    keychainModule ??= importKeychain();
    return keychainModule;
  }
  async read(key: string) {
    const keychain = await this.load();
    if (!keychain) return this.fallback.read(key);
    const value = await keychain.getGenericPassword({ service: key });
    return value ? value.password : undefined;
  }
  async write(key: string, value: string) {
    const keychain = await this.load();
    if (!keychain) return this.fallback.write(key, value);
    const result = await keychain.setGenericPassword("session", value, {
      service: key,
      accessible: keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      storage: keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
    });
    if (!result) throw new Error("Keychain write failed");
  }
  async delete(key: string) {
    const keychain = await this.load();
    if (!keychain) return this.fallback.delete(key);
    await keychain.resetGenericPassword({ service: key });
  }
}
