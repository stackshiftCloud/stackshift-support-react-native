import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import type { StackshiftSupportClient } from "./client";

export function useSupportRealtime(
  client: StackshiftSupportClient,
  active: boolean,
  refresh: () => void,
) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    let detach: (() => void) | undefined;
    const follow = (state: AppStateStatus | null) => {
      if (active && (state === "active" || state === null))
        detach ??= client.realtime.attach({
          event: (action) => {
            if (["messages", "conversation", "resync"].includes(action.kind))
              latest.current();
          },
          poll: () => latest.current(),
        });
      else {
        detach?.();
        detach = undefined;
      }
    };
    follow(AppState.currentState);
    const lifecycle = AppState.addEventListener("change", follow);
    return () => {
      lifecycle.remove();
      detach?.();
    };
  }, [client, active]);
}
