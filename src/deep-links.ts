export const legacyDeepLinkScheme = "stackshift-support";

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isConversationId = (value: unknown): value is string =>
  typeof value === "string" && uuid.test(value);

export function validScheme(scheme: string) {
  if (!/^[a-z][a-z0-9+.-]*$/i.test(scheme))
    throw new Error("deepLinkScheme must be a URL scheme");
  return scheme.toLowerCase();
}

export function conversationIdFromLink(value: string, scheme: string) {
  const match = /^([a-z][a-z0-9+.-]*):\/\/conversation\/([^/?#]+)\/?$/i.exec(
    value,
  );
  const protocol = match?.[1].toLowerCase();
  return match &&
    (protocol === scheme || protocol === legacyDeepLinkScheme) &&
    isConversationId(match[2])
    ? match[2]
    : undefined;
}

export function conversationIdFromPush(
  data: Readonly<Record<string, unknown>>,
  scheme: string,
) {
  if (isConversationId(data.conversation_id)) return data.conversation_id;
  return typeof data.deep_link === "string"
    ? conversationIdFromLink(data.deep_link, scheme)
    : undefined;
}
