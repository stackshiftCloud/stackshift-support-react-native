import { CasePanel } from "./case-panel";
import { SupportIcon } from "./support-icon";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Text,
  View,
  type ViewToken,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { StackshiftSupportClient } from "./client";
import { ConversationStore } from "./conversation-store";
import { Composer } from "./composer";
import { MessageRow } from "./message-row";
import { supportCopy, type SupportLanguage } from "./copy";
import { dayLabel, presenceLine } from "./format";
import {
  needsIdentity,
  showsAnswerActions,
  supportTimeline,
  type SupportTimelineEntry,
} from "./timeline";
import {
  AnswerActions,
  FindingsCard,
  IdentityCard,
  OfflineStrip,
  PendingBubble,
  WaitingStrip,
} from "./thread-parts";
import {
  SupportDataProvider,
  useSupportData,
  useSupportDataLoader,
  type SupportData,
} from "./support-data";
import type { SupportTheme } from "./theme";
import {
  BrandAvatar,
  DividerLabel,
  Feedback,
  IconButton,
  ios,
  metrics,
  PaletteProvider,
  PoweredBy,
  resolvePalette,
  roles,
  SupportButton,
  type,
  useHostTheme,
  usePalette,
} from "./ui";
export type ConversationViewProps = {
  client: StackshiftSupportClient;
  conversationId?: string;
  language?: SupportLanguage;
  onCreated?: (id: string) => void;
  active?: boolean;
  theme?: SupportTheme;
  strip?: React.ReactNode;
};
export type ThreadActions = { reload: () => void; latest: () => void };
type ThreadActionsRef = React.RefObject<ThreadActions | undefined>;
export function StackshiftConversationView(
  props: ConversationViewProps & { autoSend?: boolean; actions?: ThreadActionsRef },
) {
  const inherited = useSupportData();
  const body = (
    <ConversationView
      key={`${props.conversationId ?? "new"}:${props.client.generation}`}
      {...props}
    />
  );
  return inherited ? body : <StandaloneData {...props}>{body}</StandaloneData>;
}
function StandaloneData({
  client,
  language = "en",
  active = true,
  theme,
  children,
}: ConversationViewProps & { children: React.ReactNode }) {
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
function ThreadMenu({
  actions,
  language,
}: {
  actions: ThreadActionsRef;
  language: SupportLanguage;
}) {
  const palette = usePalette(),
    t = supportCopy(language);
  const [open, setOpen] = useState(false);
  const run = (action: "reload" | "latest") => {
    setOpen(false);
    actions.current?.[action]();
  };
  const show = () => {
    if (!ios) {
      setOpen(true);
      return;
    }
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [t("reload"), t("latest"), t("cancel")], cancelButtonIndex: 2 },
      (index) => {
        if (index === 0) run("reload");
        if (index === 1) run("latest");
      },
    );
  };
  return (
    <>
      <IconButton
        label={t("more")}
        icon={ios ? "moreHorizontal" : "moreVertical"}
        size={ios ? 24 : 22}
        color={ios ? palette.accentText : palette.fg}
        onPress={show}
      />
      {ios ? null : (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            onPress={() => setOpen(false)}
            style={roles.fill}
          >
            <View
              style={{
                position: "absolute",
                top: 56,
                right: 8,
                minWidth: 180,
                paddingVertical: 8,
                borderRadius: 4,
                backgroundColor: palette.raised,
                shadowColor: "#000000",
                shadowOpacity: 0.3,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 4 },
                elevation: 3,
              }}
            >
              {(["reload", "latest"] as const).map((action) => (
                <Pressable
                  key={action}
                  accessibilityRole="menuitem"
                  onPress={() => run(action)}
                  style={({ pressed }) => [
                    roles.row,
                    {
                      minHeight: metrics.touch,
                      paddingHorizontal: 12,
                      backgroundColor: pressed ? palette.strong : "transparent",
                    },
                  ]}
                >
                  <Text style={[type.body, { color: palette.fg }]}>{t(action)}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Modal>
      )}
    </>
  );
}
export function ConversationHeader({
  client,
  language,
  onBack,
  accessory,
  actions,
}: {
  client: StackshiftSupportClient;
  language: SupportLanguage;
  onBack: () => void;
  accessory?: React.ReactNode;
  actions?: ThreadActionsRef;
}) {
  const palette = usePalette(),
    data = useSupportData(),
    t = supportCopy(language);
  const brand = data?.branding?.brand_name || t("support"),
    logo = data?.branding?.messenger.logo_asset_path ?? data?.branding?.messenger.logo_url,
    subtitle = presenceLine(data, language, ios);
  if (ios)
    return (
      <View
        style={[
          roles.row,
          {
            minHeight: 52,
            paddingHorizontal: 6,
            borderBottomWidth: 1,
            borderBottomColor: palette.line,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("back")}
          onPress={onBack}
          style={({ pressed }) => [
            roles.row,
            { minHeight: metrics.touch, paddingHorizontal: 6, gap: 2, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <SupportIcon name="back22" size={24} color={palette.accentText} />
          <Text style={[type.body, { color: palette.accentText }]}>{t("messages")}</Text>
        </Pressable>
        <View style={[roles.fill, { alignItems: "center" }]}>
          <View style={[roles.row, { gap: 6 }]}>
            <BrandAvatar client={client} logo={logo} name={brand} size={20} sparkle={false} />
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={{ color: palette.fg, fontSize: 16, lineHeight: 20, fontWeight: "600" }}
            >
              {brand}
            </Text>
          </View>
          {subtitle ? (
            <Text numberOfLines={1} style={[type.small, { color: palette.muted }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View style={[roles.row, { minWidth: 96, justifyContent: "flex-end" }]}>
          {accessory}
          {actions ? <ThreadMenu actions={actions} language={language} /> : null}
        </View>
      </View>
    );
  return (
    <View style={[roles.row, { minHeight: 64, paddingHorizontal: 4, gap: 4 }]}>
      <IconButton label={t("back")} icon="backArrow" onPress={onBack} />
      <BrandAvatar client={client} logo={logo} name={brand} size={36} round />
      <View style={[roles.fill, { paddingLeft: 8 }]}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ color: palette.fg, fontSize: 16, lineHeight: 22, fontWeight: "500" }}
        >
          {brand}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={[type.meta, { color: palette.muted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {accessory}
      {actions ? <ThreadMenu actions={actions} language={language} /> : null}
    </View>
  );
}
function useKeyboard(root: React.RefObject<View | null>) {
  const [state, setState] = useState({ visible: false, overlap: 0 });
  useEffect(() => {
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        if (ios) {
          setState({ visible: true, overlap: 0 });
          return;
        }
        root.current?.measureInWindow((_x, y, _width, height) =>
          setState({
            visible: true,
            overlap: Math.max(0, y + height - event.endCoordinates.screenY),
          }),
        );
      },
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => setState({ visible: false, overlap: 0 }),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, [root]);
  return state;
}
function ConversationView({
  client,
  conversationId,
  language = "en",
  active = true,
  onCreated,
  strip,
  autoSend,
  actions,
}: ConversationViewProps & { autoSend?: boolean; actions?: ThreadActionsRef }) {
  const store = useMemo(
    () => new ConversationStore(client, conversationId),
    [client, conversationId],
  );
  store.locale = language;
  const revision = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    store.snapshot,
  );
  const list = useRef<FlatList<SupportTimelineEntry>>(null),
    root = useRef<View>(null),
    palette = usePalette(),
    data = useSupportData(),
    insets = useSafeAreaInsets(),
    keyboard = useKeyboard(root),
    t = supportCopy(language);
  const [bottom, setBottom] = useState(true);
  const currentStore = useRef(store);
  const activeView = useRef(active);
  activeView.current = active;
  currentStore.current = store;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 1 });
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<SupportTimelineEntry>[] }) => {
      const current = currentStore.current;
      const tail = current.messages.at(-1)?.id;
      current.setVisibleTail(
        Boolean(
          tail &&
          viewableItems.some(
            (item) => item.isViewable && item.item.key === tail,
          ),
        ),
      );
    },
  );
  useEffect(() => {
    store.foreground =
      activeView.current &&
      (AppState.currentState === null || AppState.currentState === "active");
    store.start();
    const subscription = AppState.addEventListener("change", (state) =>
      store.setForeground(activeView.current && state === "active"),
    );
    return () => {
      subscription.remove();
      store.dispose();
    };
  }, [store]);
  useEffect(() => {
    store.setForeground(
      active &&
        (AppState.currentState === null || AppState.currentState === "active"),
    );
  }, [store, active]);
  useEffect(() => {
    if (bottom) void store.markVisibleRead();
  }, [store, bottom, revision]);
  const sentOnMount = useRef(false);
  useEffect(() => {
    if (!autoSend || sentOnMount.current || store.id) return;
    sentOnMount.current = true;
    if (!store.draft.body.trim() || store.draft.intent) return;
    void store.send().then((id) => {
      if (id) onCreated?.(id);
    });
  }, [store, autoSend, onCreated]);
  function latest() {
    list.current?.scrollToOffset({ offset: 0, animated: true });
    setBottom(true);
  }
  if (actions)
    actions.current = {
      reload: () => {
        void store.refresh();
      },
      latest,
    };
  async function reply(text: string) {
    const id = await store.reply(text);
    if (id && !conversationId) onCreated?.(id);
    latest();
  }
  if (!client.isAuthenticated) return <Feedback text={t("expired")} />;
  const draft = store.draft,
    conversation = store.conversation,
    messages = store.messages;
  const composerEmpty =
    !draft.body.trim() && !draft.attachments.length && !draft.intent;
  const identity = needsIdentity(conversation, messages);
  const entries = supportTimeline(conversation, messages, {
    identity,
    actions: showsAnswerActions(conversation, messages, composerEmpty),
  });
  const lastOwn = [...messages].reverse().find(
    (message) => message.author_type === "contact" && !message.ai_generated,
  );
  const readUpTo = conversation?.staff_read_sequence ?? 0;
  const brand = data?.branding?.brand_name || t("support"),
    logo = data?.branding?.messenger.logo_asset_path ?? data?.branding?.messenger.logo_url;
  const team = data?.availability?.team;
  const waiting = conversation?.ai_state === "waiting_for_person";
  const showAttribution = data?.branding?.show_attribution && !keyboard.visible;
  function renderEntry({ item }: { item: SupportTimelineEntry }) {
    switch (item.kind) {
      case "day":
        return <DividerLabel text={dayLabel(item.date, language)} />;
      case "handover":
        return (
          <View style={{ gap: 8, paddingTop: 6 }}>
            <DividerLabel text={t("handedOver")} />
            {item.handover.checks?.length ? (
              <FindingsCard checks={item.handover.checks} language={language} />
            ) : null}
          </View>
        );
      case "identity":
        return (
          <IdentityCard
            client={client}
            profile={data?.profile}
            onSaved={(profile) => data?.setProfile(profile)}
            language={language}
          />
        );
      case "message":
        return (
          <MessageRow
            client={client}
            message={item.message}
            language={language}
            first={item.first}
            last={item.last}
            seen={item.message.id === lastOwn?.id && readUpTo >= item.message.sequence}
            brandName={brand}
            logo={logo}
            actions={
              item.actions ? (
                <AnswerActions
                  language={language}
                  onReply={(text) => {
                    void reply(text);
                  }}
                />
              ) : undefined
            }
          />
        );
    }
  }
  const content = (
    <>
      {store.offline ? <OfflineStrip language={language} /> : null}
      {strip}
      {store.loading && !store.initialized ? (
        <ActivityIndicator
          style={{ paddingTop: 16 }}
          accessibilityLabel={t("loading")}
          color={palette.muted}
        />
      ) : null}
      {store.error && !store.offline ? (
        <Feedback
          tone="danger"
          text={t(store.unavailable ? "unavailable" : "loadError")}
          action={t("retry")}
          onAction={() => {
            void store.refresh();
          }}
        />
      ) : null}
      {store.readError ? <Feedback text={t("readError")} /> : null}
      <FlatList
        ref={list}
        style={roles.fill}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexGrow: 1,
          justifyContent: "flex-end",
        }}
        data={[...entries].reverse()}
        inverted
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={ios ? "interactive" : "on-drag"}
        maintainVisibleContentPosition={{
          minIndexForVisible: 0,
          autoscrollToTopThreshold: 48,
        }}
        renderItem={renderEntry}
        ListHeaderComponent={
          draft.intent ? (
            <PendingBubble
              intent={draft.intent}
              sending={draft.sending}
              offline={store.offline}
              failed={Boolean(draft.error)}
              language={language}
            />
          ) : null
        }
        ListEmptyComponent={
          store.loading || draft.intent ? null : (
            <Text
              style={[
                type.label,
                { color: palette.muted, textAlign: "center", paddingVertical: 24 },
              ]}
            >
              {t(conversationId ? "noMessages" : "emptyDetail")}
            </Text>
          )
        }
        ListFooterComponent={
          <View style={{ gap: 12 }}>
            <CasePanel store={store.caseStatus} language={language} />
            {store.previous ? (
              <SupportButton
                title={t(store.olderLoading ? "loading" : "older")}
                disabled={store.olderLoading}
                onPress={() => {
                  void store.older();
                }}
              />
            ) : null}
          </View>
        }
        onContentSizeChange={() => {
          if (bottom)
            list.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        onScroll={(event) => {
          const visible = event.nativeEvent.contentOffset.y <= 48;
          setBottom(visible);
          if (!visible) store.setVisibleTail(false);
        }}
        onViewableItemsChanged={onViewableItemsChanged.current}
        viewabilityConfig={viewabilityConfig.current}
        scrollEventThrottle={100}
      />
      {!bottom ? (
        <View style={{ alignItems: "center", paddingBottom: 8 }}>
          <SupportButton title={t("latest")} onPress={latest} />
        </View>
      ) : null}
      {conversation?.state === "resolved" ? (
        <Feedback text={t("resolved")} />
      ) : null}
      {waiting ? (
        <WaitingStrip
          members={team?.members ?? []}
          label={conversation?.handover?.expected_wait_label}
          language={language}
        />
      ) : null}
      <Composer
        store={store}
        language={language}
        onCreated={(id) => {
          latest();
          onCreated?.(id);
        }}
      />
      <View
        style={{
          backgroundColor: palette.bg,
          paddingBottom: keyboard.visible ? keyboard.overlap : insets.bottom,
        }}
      >
        {showAttribution ? <PoweredBy text={t("poweredBy")} /> : null}
      </View>
    </>
  );
  return ios ? (
    <KeyboardAvoidingView
      style={[roles.fill, { backgroundColor: palette.bg }]}
      behavior="padding"
    >
      {content}
    </KeyboardAvoidingView>
  ) : (
    <View ref={root} style={[roles.fill, { backgroundColor: palette.bg }]}>
      {content}
    </View>
  );
}
