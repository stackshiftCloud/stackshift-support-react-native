import {
  SupportCallRequests,
  type SupportCallMediaEngine,
  type SupportCallMediaOptions,
} from "./call-media";
import {
  decodeAvailability,
  decodeCall,
  decodeCallback,
  decodeJoin,
  decodeSegment,
  decodeSlots,
  type SupportCall,
  type SupportCallSegment,
} from "./call-models";
import { validateCase, type SupportCaseResponse } from "./cases";
import {
  normalizeBootstrap,
  type SupportAvailability,
  type SupportBootstrap,
  type SupportKnowledgeArticle,
  type SupportKnowledgeResult,
} from "./branding";
import { SupportTransport, deviceTimezone } from "./transport";
import {
  conversationIdFromLink,
  conversationIdFromPush,
  legacyDeepLinkScheme,
  validScheme,
} from "./deep-links";
import {
  xhrEventConnector,
  type SupportEventHandlers,
} from "./event-connector";
import { defaultRealtimeTiming, SupportRealtime } from "./realtime";
import type {
  AttachmentReservation,
  ConversationPage,
  MessagePage,
  SupportAttachment,
  SupportConversation,
  SupportConversationRecord,
  SupportMessage,
  SupportVisitorProfile,
} from "./models";
export * from "./models";
const segment = encodeURIComponent;
export class StackshiftSupportClient extends SupportTransport {
  callMedia: SupportCallMediaEngine | null = null;
  readonly callRequests = new SupportCallRequests();
  openCall(callId: string): void {
    this.callRequests.open(callId);
  }
  async callAvailability(conversationId: string, signal?: AbortSignal) {
    return decodeAvailability(
      await this.request(
        "GET",
        `/calls/availability?conversation_id=${segment(conversationId)}`,
        undefined,
        { signal },
      ),
    );
  }
  async startCall(
    conversationId: string,
    recordingAccepted: boolean,
    idempotencyKey: string,
  ) {
    return this.requireCall(
      await this.request(
        "POST",
        `/conversations/${segment(conversationId)}/calls`,
        { media: "audio", recording_accepted: recordingAccepted },
        { idempotencyKey },
      ),
    );
  }
  async activeCall() {
    const envelope = await this.request<{ call?: unknown }>("GET", "/calls/active");
    return decodeCall(envelope?.call);
  }
  async call(id: string) {
    return this.requireCall(await this.request("GET", `/calls/${segment(id)}`));
  }
  async joinCall(id: string, deviceLabel?: string) {
    return decodeJoin(
      await this.request(
        "POST",
        `/calls/${segment(id)}/join`,
        deviceLabel ? { device_label: deviceLabel } : {},
      ),
    );
  }
  async moveCallHere(id: string) {
    return decodeJoin(
      await this.request("POST", `/calls/${segment(id)}/move-here`, {}),
    );
  }
  async requestPerson(callId: string) {
    return this.requireCall(
      await this.request("POST", `/calls/${segment(callId)}/handover`, {}),
    );
  }
  stillHere(callId: string) {
    return this.request<void>("POST", `/calls/${segment(callId)}/still-here`, {});
  }
  async endCall(id: string, reason: "caller_hangup" | "switched_to_chat") {
    return this.requireCall(
      await this.request("POST", `/calls/${segment(id)}/end`, { reason }),
    );
  }
  declineCall(id: string) {
    return this.request<void>("POST", `/calls/${segment(id)}/decline`, {});
  }
  rateCall(id: string, helpful: boolean) {
    return this.request<void>("POST", `/calls/${segment(id)}/rating`, { helpful });
  }
  async callTranscript(id: string) {
    const body = await this.request<{ segments?: unknown[] }>(
      "GET",
      `/calls/${segment(id)}/transcript`,
    );
    return (body?.segments ?? [])
      .map(decodeSegment)
      .filter((item): item is SupportCallSegment => item !== null);
  }
  async callbackSlots(date: string) {
    return decodeSlots(
      await this.request("GET", `/calls/callback-slots?date=${segment(date)}`),
    );
  }
  async bookCallback(
    conversationId: string,
    scheduledFor: string | undefined,
    idempotencyKey: string,
  ) {
    const callback = decodeCallback(
      await this.request(
        "POST",
        `/conversations/${segment(conversationId)}/callbacks`,
        scheduledFor
          ? { kind: "slot", scheduled_for: scheduledFor }
          : { kind: "asap" },
        { idempotencyKey },
      ),
    );
    if (!callback) throw new Error("Invalid callback response");
    return callback;
  }
  async activeCallback() {
    const envelope = await this.request<{ callback?: unknown }>(
      "GET",
      "/callbacks/active",
    );
    return decodeCallback(envelope?.callback);
  }
  cancelCallback(id: string) {
    return this.request<void>("DELETE", `/callbacks/${segment(id)}`);
  }
  callMediaApi(): SupportCallMediaOptions["api"] {
    return {
      baseUrl: `${this.apiOrigin}/support/native/v1`,
      headers: () => this.mediaHeaders(),
    };
  }
  openCallEvents(callId: string, handlers: SupportEventHandlers) {
    const token = this.currentSession?.access_token;
    if (!token) return undefined;
    return (this.options.eventConnector ?? xhrEventConnector)(
      {
        url: `${this.apiOrigin}/support/native/v1/calls/${segment(callId)}/events`,
        headers: { Accept: "text/event-stream", Authorization: `Bearer ${token}` },
      },
      handlers,
    );
  }
  private requireCall(value: unknown): SupportCall {
    const call = decodeCall(value);
    if (!call) throw new Error("Invalid call response");
    return call;
  }
  async caseStatus(id: string, signal?: AbortSignal) {
    return validateCase(
      await this.request<SupportCaseResponse>(
        "GET",
        `/conversations/${segment(id)}/case`,
        undefined,
        { signal },
      ),
      id,
    );
  }
  confirmCaseAction(
    id: string,
    receiptId: string,
    revision: number,
    signal?: AbortSignal,
  ) {
    if (!Number.isSafeInteger(revision) || revision < 1)
      return Promise.reject(new Error("Invalid revision"));
    return this.request<void>(
      "POST",
      `/conversations/${segment(id)}/case/confirmations/${segment(receiptId)}`,
      undefined,
      { signal, revision },
    );
  }
  navigationIntent?: { version: number; id: string };
  private navigationVersion = 0;
  openConversation(id: string) {
    if (id) {
      this.navigationIntent = { version: ++this.navigationVersion, id };
      this.changed();
    }
  }
  handleDeepLink(value: string) {
    const id = this.conversationId(value);
    if (!id) return false;
    this.openConversation(id);
    return true;
  }
  handlePush(data: Readonly<Record<string, unknown>>) {
    const id = this.conversationIdFromPush(data);
    if (!id) return false;
    this.openConversation(id);
    return true;
  }
  readonly deepLinkScheme = validScheme(
    this.options.deepLinkScheme ?? legacyDeepLinkScheme,
  );
  deepLink(conversationId: string) {
    return `${this.deepLinkScheme}://conversation/${segment(conversationId)}`;
  }
  conversationIdFromPush(data: Readonly<Record<string, unknown>>) {
    return conversationIdFromPush(data, this.deepLinkScheme);
  }
  private realtimeController?: SupportRealtime;
  get realtime() {
    return (this.realtimeController ??= new SupportRealtime(
      this,
      this.options.eventConnector ?? xhrEventConnector,
      { ...defaultRealtimeTiming, ...this.options.realtimeTiming },
    ));
  }
  get ticketsRevision() {
    return this.realtime.ticketsRevision;
  }
  onTicketsChanged(listener: () => void) {
    return this.realtime.onTicketsChanged(listener);
  }
  override destroy() {
    this.navigationIntent = undefined;
    super.destroy();
  }
  async bootstrap(signal?: AbortSignal): Promise<SupportBootstrap> {
    return normalizeBootstrap(
      await this.request(
        "POST",
        "/bootstrap",
        { publishable_key: this.publishableKey },
        { authenticated: false, signal },
      ),
    );
  }
  private brandingRequest?: Promise<SupportBootstrap>;
  brandingValue?: SupportBootstrap;
  branding() {
    return (this.brandingRequest ??= this.bootstrap().then(
      (value) => {
        this.brandingValue = value;
        return value;
      },
      (error) => {
        this.brandingRequest = undefined;
        throw error;
      },
    ));
  }
  availability(locale: string, signal?: AbortSignal) {
    return this.request<SupportAvailability>(
      "GET",
      `/availability?locale=${segment(locale)}`,
      undefined,
      { signal },
    );
  }
  async searchKnowledge(
    query: string,
    locale: string,
    limit = 10,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      locale,
      q: query.trim(),
      limit: String(Math.min(25, Math.max(1, limit))),
    });
    return (
      await this.request<{ items: SupportKnowledgeResult[] }>(
        "GET",
        `/knowledge/search?${params}`,
        undefined,
        { signal },
      )
    ).items;
  }
  knowledgeArticle(locale: string, slug: string, signal?: AbortSignal) {
    return this.request<SupportKnowledgeArticle>(
      "GET",
      `/knowledge/articles/${segment(locale)}/${segment(slug)}`,
      undefined,
      { signal },
    );
  }
  assetSource(reference?: string) {
    if (!reference) return undefined;
    if (reference.startsWith("/support/native/v1/")) {
      const token = this.currentSession?.access_token;
      return token
        ? {
            uri: `${this.apiOrigin}${reference}`,
            headers: { Authorization: `Bearer ${token}` },
          }
        : undefined;
    }
    return reference.startsWith("https://") ? { uri: reference } : undefined;
  }
  async conversations(cursor?: string, signal?: AbortSignal) {
    return (await this.conversationPage(cursor, signal)).items;
  }
  conversationPage(cursor?: string, signal?: AbortSignal) {
    return this.request<ConversationPage>(
      "GET",
      `/conversations${cursor ? `?cursor=${segment(cursor)}` : ""}`,
      undefined,
      { signal },
    );
  }
  async retainedConversations(
    lastKnownId?: string,
    signal?: AbortSignal,
  ): Promise<ConversationPage> {
    const epoch = this.generation;
    let page = await this.conversationPage(undefined, signal);
    const items = [...page.items];
    while (
      lastKnownId &&
      !items.some((row) => row.id === lastKnownId) &&
      page.next_cursor
    ) {
      this.assertGeneration(epoch);
      page = await this.conversationPage(page.next_cursor, signal);
      items.push(...page.items);
    }
    this.assertGeneration(epoch);
    return { ...page, items };
  }
  conversation(id: string, signal?: AbortSignal) {
    return this.request<SupportConversation>(
      "GET",
      `/conversations/${segment(id)}`,
      undefined,
      { signal },
    );
  }
  createConversation(
    body: string,
    idempotencyKey: string,
    attachmentIds: readonly string[] = [],
    signal?: AbortSignal,
  ) {
    return this.request<{
      conversation: SupportConversationRecord;
      message: SupportMessage;
    }>(
      "POST",
      "/conversations",
      { body, attachment_ids: attachmentIds },
      { idempotencyKey, signal },
    );
  }
  async messages(
    id: string,
    options: {
      beforeSequence?: number;
      afterSequence?: number;
      signal?: AbortSignal;
    } = {},
  ) {
    return (await this.messagePage(id, options)).items;
  }
  messagePage(
    id: string,
    options: {
      beforeSequence?: number;
      afterSequence?: number;
      locale?: string;
      signal?: AbortSignal;
    } = {},
  ) {
    const params = new URLSearchParams();
    if (options.beforeSequence !== undefined)
      params.set("before_sequence", String(options.beforeSequence));
    if (options.afterSequence !== undefined)
      params.set("after_sequence", String(options.afterSequence));
    if (options.locale) params.set("locale", options.locale);
    return this.request<MessagePage>(
      "GET",
      `/conversations/${segment(id)}/messages?${params}`,
      undefined,
      { signal: options.signal },
    );
  }
  send(
    id: string,
    body: string,
    idempotencyKey: string,
    attachmentIds: readonly string[] = [],
    signal?: AbortSignal,
  ) {
    return this.request<SupportMessage>(
      "POST",
      `/conversations/${segment(id)}/messages`,
      { body, attachment_ids: attachmentIds },
      { idempotencyKey, signal },
    );
  }
  markRead(id: string, sequence: number, signal?: AbortSignal) {
    return this.request<void>(
      "PUT",
      `/conversations/${segment(id)}/read-position`,
      { sequence },
      { signal },
    );
  }
  tickets(cursor?: string) {
    return this.request<{
      items: unknown[];
      next_cursor: string | null;
      total_count: number;
    }>(
      "GET",
      `/tickets${cursor ? `?cursor=${segment(cursor)}` : ""}`,
    );
  }
  ticket(id: string) {
    return this.request("GET", `/tickets/${segment(id)}`);
  }
  createTicket<T>(ticket: T, idempotencyKey: string) {
    return this.request("POST", "/tickets", ticket, { idempotencyKey });
  }
  replyToTicket(
    id: string,
    body: string,
    idempotencyKey: string,
    attachmentIds: readonly string[] = [],
  ) {
    return this.request(
      "POST",
      `/tickets/${segment(id)}/replies`,
      { body, attachment_ids: attachmentIds },
      { idempotencyKey },
    );
  }
  reserveAttachment(
    filename: string,
    contentType: string,
    byteSize: number,
    sha256: string,
    signal?: AbortSignal,
  ) {
    return this.request<AttachmentReservation>(
      "POST",
      "/attachments",
      { filename, content_type: contentType, byte_size: byteSize, sha256 },
      { signal },
    );
  }
  completeAttachment(id: string, signal?: AbortSignal) {
    return this.request<void>(
      "POST",
      `/attachments/${segment(id)}/complete`,
      {},
      { signal },
    );
  }
  reserveAudio(
    filename: string,
    contentType: string,
    byteSize: number,
    sha256: string,
    signal?: AbortSignal,
  ) {
    return this.request<AttachmentReservation>(
      "POST",
      "/audio",
      {
        filename,
        content_type: contentType,
        byte_size: byteSize,
        sha256,
        source_channel: "react_native",
      },
      { signal },
    );
  }
  completeAudio(id: string, signal?: AbortSignal) {
    return this.request<void>(
      "POST",
      `/audio/${segment(id)}/complete`,
      {},
      { signal },
    );
  }
  attachmentStatus(id: string, signal?: AbortSignal) {
    return this.request<SupportAttachment>(
      "GET",
      `/attachments/${segment(id)}/status`,
      undefined,
      { signal },
    );
  }
  downloadAttachment(id: string, signal?: AbortSignal) {
    return this.binary(`/attachments/${segment(id)}`, signal);
  }
  profile(signal?: AbortSignal) {
    return this.request<SupportVisitorProfile>("GET", "/profile", undefined, {
      signal,
    });
  }
  setProfile(input: { displayName?: string; email?: string }) {
    const displayName = input.displayName?.trim(),
      email = input.email?.trim();
    if (!displayName && !email)
      return Promise.reject(new Error("A name or email is required"));
    return this.request<SupportVisitorProfile>("PUT", "/profile", {
      ...(displayName ? { display_name: displayName } : {}),
      ...(email ? { email } : {}),
      ...deviceTimezone(),
    });
  }
  registerPush(token: string, appId: string, platform: "android" | "ios") {
    return this.request<{ id: string }>("PUT", "/devices", {
      token,
      app_id: appId,
      platform,
    });
  }
  revokeDevice(id: string) {
    return this.request<void>("DELETE", `/devices/${segment(id)}`);
  }
  conversationId(deepLink: string) {
    return conversationIdFromLink(deepLink, this.deepLinkScheme);
  }
}
