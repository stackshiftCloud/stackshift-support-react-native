import type { StackshiftSupportClient } from "./client";
import type { SupportEventAction } from "./events";
import type { MessagePage, SupportAttachment, SupportMessage } from "./models";

export const scanning = (file: SupportAttachment) =>
  !["ready", "rejected", "deleted"].includes(file.state);

export async function messagesAfter(
  client: StackshiftSupportClient,
  id: string,
  afterSequence: number,
  signal: AbortSignal,
  maxPages = 20,
  locale?: string,
) {
  const items: SupportMessage[] = [];
  for (let index = 0; index < maxPages; index++) {
    const page = await client.messagePage(id, { afterSequence, signal, locale });
    items.push(...page.items);
    if (page.next_sequence === null || page.next_sequence === undefined) break;
    afterSequence = page.next_sequence;
  }
  return items;
}

export async function bridgeToLoaded(
  client: StackshiftSupportClient,
  id: string,
  first: number | undefined,
  signal: AbortSignal,
  live: () => boolean,
  locale?: string,
) {
  let page: MessagePage = await client.messagePage(id, { signal, locale });
  if (!live()) return undefined;
  const items = [...page.items];
  while (
    first !== undefined &&
    items.length &&
    items[0].sequence > first &&
    page.previous_sequence
  ) {
    page = await client.messagePage(id, {
      beforeSequence: page.previous_sequence,
      signal,
      locale,
    });
    if (!live()) return undefined;
    items.unshift(...page.items);
  }
  return {
    previous: page.previous_sequence,
    items: items.filter(
      (message) => first === undefined || message.sequence >= first,
    ),
  };
}

export type ConversationSyncHost = {
  readonly client: StackshiftSupportClient;
  readonly id?: string;
  readonly busy: boolean;
  readonly initialized: boolean;
  readonly scanningAttachments: boolean;
  refresh(): Promise<void>;
  loadChange(kind: "newer" | "detail", id: string): Promise<void>;
  refreshAttachments(): Promise<void>;
  readonly caseStatus: { refresh(): Promise<void> };
};

export class ConversationSync {
  private active = false;
  private detach?: () => void;
  private pending = new Set<"full" | "newer" | "detail">();
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly host: ConversationSyncHost,
    private readonly attachmentPollMs: number,
  ) {}

  setActive(active: boolean) {
    this.active = active;
    if (active)
      this.detach ??= this.host.client.realtime.attach({
        event: (action) => this.apply(action),
        poll: () => void this.host.refresh(),
      });
    else {
      this.detach?.();
      this.detach = undefined;
      this.pending.clear();
    }
    this.watchAttachments();
  }

  private apply(action: SupportEventAction) {
    if (action.kind === "resync") this.pending.add("full");
    else if (action.kind === "case") {
      if (this.host.id && action.conversationId === this.host.id)
        void this.host.caseStatus.refresh();
    } else if (
      (action.kind === "messages" || action.kind === "conversation") &&
      this.host.id &&
      action.conversationId === this.host.id
    )
      this.pending.add(
        action.kind === "conversation"
          ? "detail"
          : action.redacted
            ? "full"
            : "newer",
      );
    void this.drain();
  }

  async drain() {
    if (!this.active || this.host.busy || !this.pending.size) return;
    if (this.pending.has("full") || !this.host.initialized) {
      this.pending.clear();
      return this.host.refresh();
    }
    const kind = this.pending.has("newer") ? "newer" : "detail";
    this.pending.delete(kind);
    if (this.host.id) return this.host.loadChange(kind, this.host.id);
  }

  watchAttachments() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.active && this.host.scanningAttachments)
      this.timer = setTimeout(() => {
        this.timer = undefined;
        void this.host.refreshAttachments();
      }, this.attachmentPollMs);
  }
}
