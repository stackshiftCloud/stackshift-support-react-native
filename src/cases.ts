export type SupportCase = {
  id: string;
  conversation_id: string;
  state:
    | "active"
    | "waiting_for_customer"
    | "waiting_for_approval"
    | "waiting_for_external_result"
    | "human_owned"
    | "completed"
    | "failed"
    | "cancelled";
  revision: number;
  questions: { fact: string; prompt: Record<string, string> }[];
  deadline_at: string;
  engineering_status?: "preparing" | "engineering" | "waiting_deployment" | "verified" | "failed" | "cancelled";
};
export type SupportCaseConfirmation = {
  receipt_id: string;
  revision: number;
  operation: string;
  arguments: Record<string, string | number | boolean>;
  expires_at: string;
};
export type SupportCaseResponse = {
  case: SupportCase | null;
  confirmations: SupportCaseConfirmation[];
};
export function validateCase(
  value: SupportCaseResponse,
  conversationId: string,
) {
  if (
    !value ||
    !Array.isArray(value.confirmations) ||
    (value.case && value.case.conversation_id !== conversationId) ||
    (value.case?.engineering_status !== undefined && !["preparing", "engineering", "waiting_deployment", "verified", "failed", "cancelled"].includes(value.case.engineering_status)) ||
    (!value.case && value.confirmations.length) ||
    value.confirmations.some(
      (receipt) =>
        !Number.isSafeInteger(receipt.revision) ||
        receipt.revision < 1 ||
        !receipt.arguments ||
        Object.values(receipt.arguments).some(
          (v) => !["string", "number", "boolean"].includes(typeof v),
        ),
    )
  ) {
    throw new Error("Invalid case response");
  }
  return value;
}
export function confirmationExpired(receipt: SupportCaseConfirmation) {
  const expiry = Date.parse(receipt.expires_at);
  return !Number.isFinite(expiry) || expiry <= Date.now();
}
