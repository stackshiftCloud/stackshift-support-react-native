import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  Pressable,
  Text,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import type { StackshiftSupportClient, SupportConversation } from "./client";
import {
  ConversationHeader,
  StackshiftConversationView,
  type ThreadActions,
} from "./conversation-view";
import { useSupportRealtime } from "./use-support-realtime";
import {
  SupportCallHeaderButton,
  SupportCallLayer,
  SupportCallStrip,
  useCallSetup,
} from "./call-screens";
import { supportCopy, type SupportLanguage } from "./copy";
import { VoiceBackContext, type VoiceBack } from "./composer";
import { listTime } from "./format";
import { conversationTitle, HomeView } from "./home-view";
import { HelpView } from "./help-view";
import { SupportIcon, type SupportIconName } from "./support-icon";
import { isOfflineError } from "./models";
import {
  SupportDataProvider,
  useSupportData,
  useSupportDataLoader,
} from "./support-data";
import type { SupportTheme } from "./theme";
import {
  BrandAvatar,
  InitialsStack,
  Chip,
  CountBadge,
  IconButton,
  ios,
  metrics,
  PaletteProvider,
  PoweredBy,
  resolvePalette,
  roles,
  StateView,
  SupportButton,
  type,
  UnreadDot,
  useHostTheme,
  usePalette,
} from "./ui";
export type SupportTab = "home" | "messages" | "help";
export type MessengerProps = {
  client: StackshiftSupportClient;
  initialConversationId?: string;
  initialTab?: SupportTab;
  language?: SupportLanguage;
  theme?: SupportTheme;
  active?: boolean;
  onClose?: () => void;
  conversationHeaderAccessory?: (conversationId?: string) => React.ReactNode;
  conversationStrip?: (conversationId?: string) => React.ReactNode;
  appName?: string;
};
export type MessengerBackRef = React.RefObject<(() => boolean) | undefined>;
export function StackshiftMessengerView(
  props: MessengerProps & { backRef?: MessengerBackRef },
) {
  const owner = useRef({ client: props.client, version: 0 });
  if (owner.current.client !== props.client) {
    owner.current = {
      client: props.client,
      version: owner.current.version + 1,
    };
  }
  useSyncExternalStore(
    props.client.subscribe,
    props.client.snapshot,
    props.client.snapshot,
  );
  return (
    <SafeAreaProvider>
      <MessengerData {...props}>
        <Messenger
          key={`${owner.current.version}:${props.client.generation}`}
          {...props}
        />
      </MessengerData>
    </SafeAreaProvider>
  );
}
function MessengerData({
  client,
  language = "en",
  active = true,
  theme,
  children,
}: MessengerProps & { children: React.ReactNode }) {
  const data = useSupportDataLoader(client, language, active),
    host = useHostTheme(theme);
  return (
    <SupportDataProvider value={data}>
      <PaletteProvider palette={resolvePalette(host, data.branding?.messenger)}>
        {children}
      </PaletteProvider>
    </SupportDataProvider>
  );
}
function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      () => setVisible(true),
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => setVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}
function Messenger({
  client,
  initialConversationId,
  initialTab = "home",
  language = "en",
  active = true,
  onClose,
  conversationHeaderAccessory,
  conversationStrip,
  appName,
  backRef,
}: MessengerProps & { backRef?: MessengerBackRef }) {
  const palette = usePalette(),
    data = useSupportData(),
    insets = useSafeAreaInsets(),
    keyboard = useKeyboardVisible(),
    t = supportCopy(language);
  const [selected, setSelected] = useState(
      client.navigationIntent?.id ?? initialConversationId,
    ),
    [creating, setCreating] = useState(false),
    [autoSend, setAutoSend] = useState(false),
    [tab, setTab] = useState<SupportTab>(initialTab),
    [helpFocus, setHelpFocus] = useState(false);
  const [items, setItems] = useState<SupportConversation[]>([]),
    [unread, setUnread] = useState(0),
    [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState<unknown>(),
    [cursor, setCursor] = useState<string | null>();
  const busy = useRef(false),
    queued = useRef(false),
    lastKnown = useRef<string | undefined>(undefined),
    cursorRef = useRef<string | null | undefined>(undefined);
  const scope = useRef<AbortController | undefined>(undefined);
  const threadActions = useRef<ThreadActions | undefined>(undefined);
  const firstInitialDestination = useRef(true);
  const backStep = useRef<() => boolean>(() => false);
  const voiceBack = useRef<VoiceBack | undefined>(undefined);
  const load = useCallback(
    async function reload(more = false): Promise<void> {
      const operation = scope.current,
        epoch = client.generation;
      if (busy.current && !more) queued.current = true;
      if (
        !operation ||
        operation.signal.aborted ||
        busy.current ||
        !client.isAuthenticated ||
        !active ||
        (more && !cursorRef.current)
      )
        return;
      busy.current = true;
      setLoading(true);
      try {
        const page = more
          ? await client.conversationPage(
              cursorRef.current ?? undefined,
              operation.signal,
            )
          : await client.retainedConversations(
              lastKnown.current,
              operation.signal,
            );
        if (operation.signal.aborted || epoch !== client.generation) return;
        setItems((current) => [
          ...new Map(
            [...(more ? current : []), ...page.items].map((item) => [
              item.id,
              item,
            ]),
          ).values(),
        ]);
        lastKnown.current = page.items.at(-1)?.id;
        cursorRef.current = page.next_cursor;
        setCursor(page.next_cursor);
        setUnread(page.total_unread_count);
        setError(undefined);
        setLoaded(true);
      } catch (failure) {
        if (!operation.signal.aborted && epoch === client.generation)
          setError(failure);
      } finally {
        if (!operation.signal.aborted && epoch === client.generation) {
          busy.current = false;
          setLoading(false);
          if (queued.current) {
            queued.current = false;
            void reload();
          }
        }
      }
    },
    [client, active],
  );
  useEffect(() => {
    scope.current = new AbortController();
    busy.current = false;
    void load();
    const lifecycle = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
    });
    const hardwareBack = BackHandler.addEventListener("hardwareBackPress", () =>
      backStep.current(),
    );
    let navigationVersion = client.navigationIntent?.version ?? 0;
    const unsubscribe = client.subscribe(() => {
      if (
        client.navigationIntent &&
        client.navigationIntent.version !== navigationVersion
      ) {
        navigationVersion = client.navigationIntent.version;
        setSelected(client.navigationIntent.id);
        setCreating(false);
      }
      void load();
    });
    return () => {
      scope.current?.abort();
      lifecycle.remove();
      hardwareBack.remove();
      unsubscribe();
    };
  }, [client, load]);
  useSupportRealtime(client, active, () => void load());
  useEffect(() => {
    if (firstInitialDestination.current) {
      firstInitialDestination.current = false;
      return;
    }
    setSelected(initialConversationId);
    setCreating(false);
  }, [initialConversationId]);
  const calls = useCallSetup(
    client,
    Boolean(data?.branding?.calls.enabled),
    active,
    (id) => {
      setSelected(id);
      setCreating(false);
    },
  );
  const inConversation = Boolean(selected || creating);
  function back() {
    setSelected(undefined);
    setCreating(false);
    setAutoSend(false);
    if (tab !== "home") setTab("messages");
    void load();
  }
  backStep.current = () => {
    if (!active) return false;
    if (inConversation && voiceBack.current) voiceBack.current.cancel();
    else if (inConversation) back();
    else if (tab !== "home") {
      setHelpFocus(false);
      setTab("home");
    } else if (onClose) onClose();
    else return false;
    return true;
  };
  if (backRef) backRef.current = backStep.current;
  function compose() {
    setAutoSend(false);
    setCreating(true);
  }
  function ask(text: string) {
    const draft = client.drafts.get("new");
    if (draft?.sending || draft?.intent) {
      setCreating(true);
      return;
    }
    client.drafts.set("new", {
      body: text,
      attachments: draft?.attachments ?? [],
      sending: false,
    });
    setAutoSend(true);
    setCreating(true);
  }
  function open(id: string) {
    setSelected(id);
    setCreating(false);
  }
  const grabber =
    ios && onClose ? (
      <View style={{ alignItems: "center", paddingTop: 6, paddingBottom: 2 }}>
        <View
          style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: palette.strong }}
        />
      </View>
    ) : null;
  if (!client.isAuthenticated)
    return (
      <View style={[roles.fill, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
        {grabber}
        <StateView icon="user" title={t("loadErrorTitle")} detail={t("expired")} />
      </View>
    );
  if (inConversation) {
    const brand = data?.branding?.brand_name || t("support");
    const hostAccessory = conversationHeaderAccessory?.(selected),
      hostStrip = conversationStrip?.(selected);
    return (
      <VoiceBackContext.Provider value={voiceBack}>
      <View style={[roles.fill, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
        {grabber}
        <ConversationHeader
          client={client}
          language={language}
          onBack={back}
          actions={selected ? threadActions : undefined}
          accessory={
            calls.supported ? (
              <View style={[roles.row, { gap: 4 }]}>
                <SupportCallHeaderButton
                  client={client}
                  conversationId={selected}
                  language={language}
                />
                {hostAccessory}
              </View>
            ) : (
              hostAccessory
            )
          }
        />
        <StackshiftConversationView
          client={client}
          conversationId={selected}
          language={language}
          active={active}
          autoSend={autoSend}
          actions={threadActions}
          strip={
            calls.supported ? (
              <>
                <SupportCallStrip
                  client={client}
                  conversationId={selected}
                  brand={brand}
                  language={language}
                />
                {hostStrip}
              </>
            ) : (
              hostStrip
            )
          }
          onCreated={(id) => {
            setAutoSend(false);
            setSelected(id);
            setCreating(false);
          }}
        />
        <SupportCallLayer
          client={client}
          conversationId={selected}
          brand={brand}
          appName={appName}
          language={language}
        />
      </View>
      </VoiceBackContext.Provider>
    );
  }
  return (
    <View style={[roles.fill, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
      {grabber}
      {tab === "home" ? (
        <HomeView
          client={client}
          language={language}
          conversations={items}
          onAsk={ask}
          onOpen={open}
          onSearch={() => {
            setHelpFocus(true);
            setTab("help");
          }}
          onClose={onClose}
        />
      ) : (
        <>
          <ScreenHeader
            title={t(tab === "messages" ? "messages" : "help")}
            language={language}
            onClose={onClose}
            onCompose={tab === "messages" && ios ? compose : undefined}
          />
          {tab === "messages" ? (
            <MessagesList
              client={client}
              language={language}
              items={items}
              loaded={loaded}
              loading={loading}
              error={error}
              cursor={cursor}
              onLoad={(more) => {
                void load(more);
              }}
              onOpen={open}
              onCompose={compose}
            />
          ) : (
            <HelpView client={client} language={language} focus={helpFocus} />
          )}
        </>
      )}
      {tab === "messages" && !ios ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ask")}
          onPress={compose}
          style={({ pressed }) => [
            roles.row,
            {
              position: "absolute",
              right: 16,
              bottom: 80 + insets.bottom + (data?.branding?.show_attribution ? 28 : 0) + 16,
              height: 56,
              paddingLeft: 16,
              paddingRight: 20,
              gap: 10,
              borderRadius: 16,
              backgroundColor: palette.accent,
              elevation: 3,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <SupportIcon name="compose" size={22} color={palette.onAccent} />
          <Text style={{ fontSize: 14, lineHeight: 20, color: palette.onAccent, fontWeight: "500" }}>
            {t("ask")}
          </Text>
        </Pressable>
      ) : null}
      {keyboard ? null : (
        <TabBar
          tab={tab}
          unread={unread}
          language={language}
          onSelect={(next) => {
            setHelpFocus(false);
            setTab(next);
          }}
        />
      )}
      <View style={{ backgroundColor: ios ? palette.bg : palette.surface, paddingBottom: insets.bottom }}>
        {data?.branding?.show_attribution && !keyboard ? (
          <PoweredBy text={t("poweredBy")} />
        ) : null}
      </View>
    </View>
  );
}
function ScreenHeader({
  title,
  language,
  onClose,
  onCompose,
}: {
  title: string;
  language: SupportLanguage;
  onClose?: () => void;
  onCompose?: () => void;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  if (ios)
    return (
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <View style={[roles.row, { minHeight: metrics.touch, justifyContent: "space-between" }]}>
          {onClose ? (
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={[roles.center, { minHeight: metrics.touch }]}
            >
              <Text style={[type.body, { color: palette.accentText }]}>{t("close")}</Text>
            </Pressable>
          ) : (
            <View />
          )}
          {onCompose ? (
            <IconButton
              label={t("ask")}
              icon="compose"
              size={22}
              color={palette.accentText}
              onPress={onCompose}
            />
          ) : null}
        </View>
        <Text accessibilityRole="header" style={[type.largeTitle, { color: palette.fg }]}>
          {title}
        </Text>
      </View>
    );
  return (
    <View style={[roles.row, { minHeight: 64, paddingHorizontal: onClose ? 4 : 16, gap: 4 }]}>
      {onClose ? <IconButton label={t("close")} icon="close" size={22} onPress={onClose} /> : null}
      <Text accessibilityRole="header" style={[type.largeTitle, { color: palette.fg }]}>
        {title}
      </Text>
    </View>
  );
}
function MessagesList({
  client,
  language,
  items,
  loaded,
  loading,
  error,
  cursor,
  onLoad,
  onOpen,
  onCompose,
}: {
  client: StackshiftSupportClient;
  language: SupportLanguage;
  items: SupportConversation[];
  loaded: boolean;
  loading: boolean;
  error: unknown;
  cursor?: string | null;
  onLoad: (more: boolean) => void;
  onOpen: (id: string) => void;
  onCompose: () => void;
}) {
  const palette = usePalette(),
    data = useSupportData(),
    t = supportCopy(language);
  const brand = data?.branding?.brand_name || t("support"),
    logo = data?.branding?.messenger.logo_asset_path ?? data?.branding?.messenger.logo_url;
  if (!items.length && error)
    return (
      <StateView
        danger
        icon="error"
        title={t("loadErrorTitle")}
        detail={isOfflineError(error) ? t("loadErrorDetail") : t("loadError")}
        action={t("retry")}
        onAction={() => onLoad(false)}
      />
    );
  if (!items.length && !loaded)
    return (
      <ActivityIndicator
        style={{ paddingTop: 24 }}
        color={palette.muted}
        accessibilityLabel={t("loading")}
      />
    );
  if (!items.length)
    return (
      <StateView
        icon="messages"
        title={t("emptyTitle")}
        detail={t("emptyDetail")}
        action={t("ask")}
        onAction={onCompose}
        primary
      />
    );
  return (
    <FlatList
      style={roles.fill}
      data={items}
      keyExtractor={(item) => item.id}
      refreshing={loading}
      onRefresh={() => onLoad(false)}
      contentContainerStyle={{ paddingBottom: ios ? 16 : 96 }}
      ListHeaderComponent={
        error ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[type.meta, { color: palette.danger, paddingHorizontal: 16, paddingBottom: 6 }]}
          >
            {t("loadError")}
          </Text>
        ) : null
      }
      renderItem={({ item }) => {
        const title = conversationTitle(item);
        const preview = item.title ? item.last_message_preview : undefined;
        const staffAuthor =
          item.last_message_author_type === "staff" && !item.last_message_ai_generated
            ? item.last_message_author_name?.trim() || undefined
            : undefined;
        const staffName = staffAuthor?.split(/\s+/)[0];
        const prefix =
          item.last_message_author_type === "contact"
            ? `${t("you")}: `
            : item.last_message_ai_generated
              ? `${t("aiPrefix")}: `
              : staffName
                ? `${staffName}: `
                : "";
        const chip =
          item.ai_state === "waiting_for_person"
            ? ([t("waitingForTeam"), "warning"] as const)
            : item.state === "resolved"
              ? ([t("stateResolved"), "neutral"] as const)
              : item.ai_state === "answering"
                ? ([t("answeredByAI"), "accent"] as const)
                : undefined;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={[
              title,
              preview,
              chip?.[0],
              item.unread_count ? `${item.unread_count} ${t("unread")}` : undefined,
            ]
              .filter(Boolean)
              .join(", ")}
            onPress={() => onOpen(item.id)}
            style={({ pressed }) => [
              roles.row,
              {
                alignItems: "flex-start",
                gap: 12,
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: palette.line,
                backgroundColor: pressed ? palette.surface : "transparent",
              },
            ]}
          >
            {staffAuthor ? (
              <InitialsStack names={[staffAuthor]} size={40} ring={palette.bg} />
            ) : (
              <BrandAvatar client={client} logo={logo} name={brand} size={40} />
            )}
            <View style={[roles.fill, { gap: 3 }]}>
              <View style={[roles.row, { gap: 8 }]}>
                <Text
                  numberOfLines={1}
                  style={[
                    type.body,
                    roles.fill,
                    { color: palette.fg, fontWeight: "600" },
                  ]}
                >
                  {title || listTime(item.created_at, language)}
                </Text>
                <Text style={[type.meta, { color: palette.muted }]}>
                  {listTime(item.last_activity_at, language)}
                </Text>
              </View>
              {preview ? (
                <Text numberOfLines={1} style={[type.label, { lineHeight: 21, color: palette.muted }]}>
                  {prefix}
                  {preview}
                </Text>
              ) : null}
              <View style={[roles.row, { justifyContent: "space-between", minHeight: 20, marginTop: 3 }]}>
                {chip ? <Chip text={chip[0]} tone={chip[1]} /> : <View />}
                {item.unread_count ? <UnreadDot /> : null}
              </View>
            </View>
          </Pressable>
        );
      }}
      ListFooterComponent={
        cursor ? (
          <View style={{ padding: 16 }}>
            <SupportButton
              title={t("loadMore")}
              disabled={loading}
              onPress={() => onLoad(true)}
            />
          </View>
        ) : null
      }
    />
  );
}
function TabBar({
  tab,
  unread,
  language,
  onSelect,
}: {
  tab: SupportTab;
  unread: number;
  language: SupportLanguage;
  onSelect: (tab: SupportTab) => void;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const tabs: [SupportTab, SupportIconName][] = [
    ["home", "home"],
    ["messages", "messages"],
    ["help", "help"],
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={[
        roles.row,
        ios
          ? {
              minHeight: 50,
              borderTopWidth: 1,
              borderTopColor: palette.line,
              backgroundColor: palette.bg,
            }
          : { minHeight: 80, backgroundColor: palette.surface },
        { gap: 0 },
      ]}
    >
      {tabs.map(([key, icon]) => {
        const selected = tab === key;
        const color = ios
          ? selected
            ? palette.accent
            : palette.muted
          : selected
            ? palette.fg
            : palette.muted;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={
              key === "messages" && unread
                ? `${t(key)}, ${unread} ${t("unread")}`
                : t(key)
            }
            accessibilityState={{ selected }}
            onPress={() => onSelect(key)}
            style={[roles.fill, roles.center, { minHeight: metrics.touch, gap: ios ? 2 : 4 }]}
          >
            <View style={[roles.center, !ios && { width: 56, height: 30 }]}>
              {ios ? null : (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                    borderRadius: 15,
                    backgroundColor: palette.accentSoft,
                    opacity: selected ? 1 : 0,
                  }}
                />
              )}
              <SupportIcon name={icon} color={color} size={22} />
              {key === "messages" && unread ? (
                <View
                  style={[
                    { position: "absolute" },
                    ios ? { top: -6, left: 14 } : { top: -6, right: -11 },
                  ]}
                >
                  <CountBadge count={unread} ring={ios ? palette.bg : palette.surface} />
                </View>
              ) : null}
            </View>
            <Text
              style={[
                ios ? { fontSize: 10, lineHeight: 12 } : type.meta,
                {
                  color: ios ? color : selected ? palette.fg : palette.muted,
                  fontWeight: selected ? (ios ? "600" : "700") : "500",
                },
              ]}
            >
              {t(key)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
