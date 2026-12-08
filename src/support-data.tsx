import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import type { StackshiftSupportClient } from "./client";
import type { SupportAvailability, SupportBootstrap } from "./branding";
import type { SupportVisitorProfile } from "./models";
import type { SupportLanguage } from "./copy";
export type SupportData = {
  branding?: SupportBootstrap;
  availability?: SupportAvailability;
  profile?: SupportVisitorProfile;
  setProfile: (profile: SupportVisitorProfile) => void;
};
const DataContext = createContext<SupportData | undefined>(undefined);
export function useSupportData() {
  return useContext(DataContext);
}
export function SupportDataProvider({
  value,
  children,
}: {
  value: SupportData;
  children: React.ReactNode;
}) {
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
export function useBranding(client: StackshiftSupportClient) {
  const [branding, setBranding] = useState(client.brandingValue);
  useEffect(() => {
    let live = true;
    client.branding().then(
      (value) => {
        if (live) setBranding(value);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [client]);
  return branding;
}
export function useSupportDataLoader(
  client: StackshiftSupportClient,
  language: SupportLanguage,
  active: boolean,
): SupportData {
  const branding = useBranding(client);
  const [availability, setAvailability] = useState<SupportAvailability>(),
    [profile, setProfile] = useState<SupportVisitorProfile>();
  const scope = useRef<AbortController | undefined>(undefined);
  const load = useCallback(async () => {
    const operation = scope.current,
      epoch = client.generation;
    if (!operation || !client.isAuthenticated || !active) return;
    const [presence, visitor] = await Promise.all([
      client.availability(language, operation.signal).catch(() => undefined),
      client.profile(operation.signal).catch(() => undefined),
    ]);
    if (operation.signal.aborted || epoch !== client.generation) return;
    if (presence) setAvailability(presence);
    if (visitor) setProfile(visitor);
  }, [client, language, active]);
  useEffect(() => {
    scope.current = new AbortController();
    void load();
    const lifecycle = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    return () => {
      scope.current?.abort();
      lifecycle.remove();
    };
  }, [load]);
  return { branding, availability, profile, setProfile };
}
