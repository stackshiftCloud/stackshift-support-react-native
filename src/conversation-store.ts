import { CaseStore } from "./case-store";
import { StackshiftSupportClient } from "./client";
import {
  bridgeToLoaded,
  ConversationSync,
  messagesAfter,
  scanning,
} from "./conversation-sync";
import {
  emptyDraft,
  freezeIntent,
  isOfflineError,
  SupportRequestError,
  utf8Size,
  type SupportAttachment,
  type SupportConversationRecord,
  type SupportMessage,
} from "./models";
export class ConversationStore {
  private listeners = new Set<() => void>();
  private revision = 0;
  private epoch: number;
  private alive = true;
  private scope = new AbortController();
  private unsubscribe?: () => void;
  private started = false;
  private readonly sync: ConversationSync;
  private readSequence = 0;
  private reading = false;
  private readRetryAt = 0;
  readonly caseStatus: CaseStore;
  conversation?: SupportConversationRecord;
  messages: SupportMessage[] = [];
  previous?: number | null;
  loading = false;
  olderLoading = false;
  initialized = false;
  foreground = true;
  visibleTail = false;
  private visibleMessageId?: string;
  error?: unknown;
  readError?: unknown;
  locale?: string;
  constructor(
    readonly client: StackshiftSupportClient,
    public id?: string,
    attachmentPollMs = 5000,
  ) {
    this.epoch = client.generation;
    this.sync = new ConversationSync(this, attachmentPollMs);
    this.caseStatus = new CaseStore(
      client,
      () => this.id,
      () => this.emit(),
    );
  }
  snapshot = () => this.revision;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private emit() {
    if (this.alive) {
      this.revision++;
      for (const listener of this.listeners) listener();
    }
  }
  private current(epoch: number) {
    return this.alive && epoch === this.client.generation;
  }
  get draft() {
    const key = this.id ?? "new";
    if (!this.client.drafts.has(key)) this.client.drafts.set(key, emptyDraft());
    return this.client.drafts.get(key)!;
  }
  get unavailable() {
    return (
      this.error instanceof SupportRequestError &&
      [403, 404].includes(this.error.status)
    );
  }
  get offline() {
    return isOfflineError(this.error) || isOfflineError(this.draft.error);
  }
  reply(text: string) {
    const draft = this.draft;
    if (
      draft.sending ||
      draft.intent ||
      draft.body.trim() ||
      draft.attachments.length
    )
      return Promise.resolve(undefined);
    this.setBody(text);
    return this.send();
  }
  get canSend() {
    return (
      this.client.isAuthenticated &&
      !this.unavailable &&
      (!this.id || Boolean(this.conversation))
    );
  }
  start() {
    this.alive = true;
    this.caseStatus.reset();
    if (this.scope.signal.aborted) this.scope = new AbortController();
    this.unsubscribe ??= this.client.subscribe(() => {
      if (this.epoch !== this.client.generation) {
        this.scope.abort();
        this.scope = new AbortController();
        this.epoch = this.client.generation;
        this.messages = [];
        this.caseStatus.reset();
        this.conversation = undefined;
        this.previous = undefined;
        this.initialized = false;
        this.loading = false;
        this.olderLoading = false;
        this.readSequence = 0;
        this.reading = false;
        this.readRetryAt = 0;
        this.error = undefined;
        this.readError = undefined;
      }
      this.emit();
      if (this.foreground) void this.refresh();
    });
    if (this.foreground) void this.refresh();
    this.started = true;
    this.syncRealtime();
  }
  setForeground(value: boolean) {
    this.foreground = value;
    this.syncRealtime();
    if (value) void this.refresh();
  }
  private syncRealtime() {
    this.sync.setActive(this.alive && this.started && this.foreground);
  }
  get busy() {
    return !this.alive || this.loading || this.olderLoading;
  }
  get scanningAttachments() {
    return this.alive && this.draft.attachments.some(scanning);
  }
  loadChange(kind: "newer" | "detail", id: string) {
    return this.load(async (signal, live) => {
      if (kind === "detail") {
        const detail = await this.client.conversation(id, signal);
        if (!live()) return;
        this.conversation = detail;
      } else {
        const after = this.messages.at(-1)?.sequence ?? 0;
        const items = await messagesAfter(
          this.client,
          id,
          after,
          signal,
          20,
          this.locale,
        );
        if (!live()) return;
        this.merge(items);
      }
    });
  }
  refreshAttachments() {
    return this.load(async (signal, live) => {
      for (const file of this.draft.attachments.filter(scanning)) {
        const status = await this.client.attachmentStatus(file.id, signal);
        if (!live()) return;
        if (this.draft.attachments.some((value) => value.id === file.id))
          this.addAttachment(status);
      }
    });
  }
  setVisibleTail(value: boolean) {
    this.visibleTail = value;
    this.visibleMessageId = value ? this.messages.at(-1)?.id : undefined;
    if (value) void this.markVisibleRead();
  }
  setBody(body: string) {
    this.draft.body = body;
    this.emit();
  }
  addAttachment(file: SupportAttachment) {
    this.draft.attachments = [
      ...this.draft.attachments.filter((item) => item.id !== file.id),
      file,
    ];
    this.emit();
    if (!this.loading) this.sync.watchAttachments();
  }
  removeAttachment(id: string) {
    this.draft.attachments = this.draft.attachments.filter(
      (file) => file.id !== id,
    );
    this.emit();
  }
  private merge(values: SupportMessage[]) {
    this.messages = [
      ...new Map(
        [...this.messages, ...values].map((message) => [message.id, message]),
      ).values(),
    ].sort((a, b) => a.sequence - b.sequence);
  }
  refresh() {
    return this.load(async (signal, live) => {
      if (this.id) {
        const detail = await this.client.conversation(this.id, signal);
        if (!live()) return;
        this.conversation = detail;
        this.emit();
        const loaded = await bridgeToLoaded(
          this.client,
          this.id,
          this.messages[0]?.sequence,
          signal,
          live,
          this.locale,
        );
        if (!loaded) return;
        if (!this.initialized) this.previous = loaded.previous;
        this.messages = loaded.items;
        this.initialized = true;
        await this.caseStatus.refresh();
      }
    });
  }
  older() {
    const id = this.id,
      beforeSequence = this.previous;
    if (!id || !beforeSequence) return Promise.resolve();
    return this.load(async (signal, live) => {
      const page = await this.client.messagePage(id, {
        beforeSequence,
        signal,
        locale: this.locale,
      });
      if (!live()) return;
      this.merge(page.items);
      this.previous = page.previous_sequence;
    }, "olderLoading");
  }
  private async load(
    work: (signal: AbortSignal, live: () => boolean) => Promise<void>,
    flag: "loading" | "olderLoading" = "loading",
  ) {
    if (this.busy || !this.client.isAuthenticated) return;
    const epoch = this.client.generation,
      signal = this.scope.signal,
      live = () => this.current(epoch);
    this[flag] = true;
    this.emit();
    try {
      await work(signal, live);
      if (live()) this.error = undefined;
    } catch (error) {
      if (live()) this.error = error;
    } finally {
      if (live()) {
        this[flag] = false;
        this.emit();
        this.sync.watchAttachments();
        void this.sync.drain();
      }
    }
  }
  async markVisibleRead() {
    const sequence = this.messages.at(-1)?.sequence;
    if (
      !this.alive ||
      !this.foreground ||
      !this.visibleTail ||
      this.visibleMessageId !== this.messages.at(-1)?.id ||
      this.reading ||
      !this.id ||
      !sequence ||
      sequence <= this.readSequence ||
      Date.now() < this.readRetryAt
    )
      return;
    const epoch = this.client.generation;
    this.reading = true;
    try {
      await this.client.markRead(this.id, sequence, this.scope.signal);
      if (this.current(epoch)) {
        this.readSequence = sequence;
        this.readError = undefined;
      }
    } catch (error) {
      if (this.current(epoch)) {
        this.readError = error;
        this.readRetryAt = Date.now() + 5000;
      }
    } finally {
      if (this.current(epoch)) {
        this.reading = false;
        this.emit();
      }
    }
  }
  async send() {
    const draft = this.draft;
    if (!this.canSend || draft.sending) return;
    if (!draft.intent) {
      if (
        (!draft.body.trim() && !draft.attachments.length) ||
        utf8Size(draft.body) > 16384 ||
        draft.attachments.length > 5 ||
        draft.attachments.some((file) => file.state !== "ready")
      )
        return;
      draft.intent = freezeIntent(draft);
    }
    const intent = draft.intent,
      epoch = this.client.generation;
    draft.sending = true;
    draft.error = undefined;
    this.emit();
    try {
      let message: SupportMessage;
      if (!this.id) {
        const result = await this.client.createConversation(
          intent.body,
          intent.key,
          intent.attachmentIds,
          this.scope.signal,
        );
        this.client.assertGeneration(epoch);
        this.id = result.conversation.id;
        this.conversation = result.conversation;
        message = result.message;
        this.client.drafts.delete("new");
        this.client.drafts.set(this.id, draft);
      } else
        message = await this.client.send(
          this.id,
          intent.body,
          intent.key,
          intent.attachmentIds,
          this.scope.signal,
        );
      this.client.assertGeneration(epoch);
      if (draft.body === intent.body) draft.body = "";
      draft.attachments = draft.attachments.filter(
        (file) => !intent.attachmentIds.includes(file.id),
      );
      draft.intent = undefined;
      if (this.alive) this.merge([message]);
      return this.id;
    } catch (error) {
      if (epoch === this.client.generation) {
        draft.error = error;
        if (error instanceof SupportRequestError && error.definitive)
          draft.intent = undefined;
      }
      return undefined;
    } finally {
      if (epoch === this.client.generation) {
        draft.sending = false;
        this.emit();
      }
    }
  }
  dispose() {
    this.caseStatus.dispose();
    this.alive = false;
    this.started = false;
    this.scope.abort();
    this.syncRealtime();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }
}
