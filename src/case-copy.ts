import { resolveSupportLanguage, type SupportLanguage } from "./copy";
const en = {
  title: "Resolution progress",
  active: "Working on your request",
  waitingForCustomer: "Waiting for your reply",
  waitingForApproval: "Waiting for approval",
  waitingForExternalResult: "Checking the result",
  humanOwned: "With the support team",
  completed: "Resolution verified",
  failed: "Needs attention",
  cancelled: "Cancelled",
  engineeringPreparing: "Preparing an engineering investigation",
  engineeringEngineering: "Engineering investigation in progress",
  engineeringWaitingDeployment: "Fix awaiting release and verification",
  engineeringVerified: "Released fix verified",
  engineeringFailed: "Engineering investigation needs attention",
  engineeringCancelled: "Engineering investigation cancelled",
  confirm: "Confirm this action",
  pending: "Confirming…",
  confirmed: "Confirmed. We are still checking the result.",
  error: "Could not update progress. Reload before confirming.",
  reload: "Reload progress",
  expires: "Expires",
  expired: "This confirmation expired. Reload progress.",
};
export type CaseTextKey = keyof typeof en;
const fr: Record<CaseTextKey, string> = {
  title: "Suivi de résolution",
  active: "Traitement de votre demande",
  waitingForCustomer: "En attente de votre réponse",
  waitingForApproval: "En attente d’approbation",
  waitingForExternalResult: "Vérification du résultat",
  humanOwned: "Transmis à l’équipe",
  completed: "Résolution vérifiée",
  failed: "Intervention nécessaire",
  cancelled: "Annulée",
  engineeringPreparing: "Préparation d’une investigation technique",
  engineeringEngineering: "Investigation technique en cours",
  engineeringWaitingDeployment: "Correction en attente de livraison et de vérification",
  engineeringVerified: "Correction livrée et vérifiée",
  engineeringFailed: "L’investigation technique nécessite une intervention",
  engineeringCancelled: "Investigation technique annulée",
  confirm: "Confirmer cette action",
  pending: "Confirmation…",
  confirmed: "Confirmé. Le résultat est encore en cours de vérification.",
  error: "Impossible d’actualiser le suivi. Rechargez avant de confirmer.",
  reload: "Recharger le suivi",
  expires: "Expire le",
  expired: "Cette confirmation a expiré. Rechargez le suivi.",
};
const pcm: Record<CaseTextKey, string> = {
  title: "How your request dey go",
  active: "We dey work on your request",
  waitingForCustomer: "We dey wait for your reply",
  waitingForApproval: "We dey wait for approval",
  waitingForExternalResult: "We dey check the result",
  humanOwned: "Support team dey handle am",
  completed: "We don confirm say e don work",
  failed: "Our team need to check am",
  cancelled: "We don cancel am",
  engineeringPreparing: "Our engineers dey prepare to check am",
  engineeringEngineering: "Our engineers dey check am",
  engineeringWaitingDeployment: "The fix dey wait to go live, then we go confirm am",
  engineeringVerified: "The fix don go live and we don confirm am",
  engineeringFailed: "Our engineers need to look into am again",
  engineeringCancelled: "We don stop the engineering check",
  confirm: "Confirm am",
  pending: "E dey confirm…",
  confirmed: "E don confirm. We still dey check the result.",
  error: "We no fit update progress. Load am again before you confirm.",
  reload: "Load am again",
  expires: "E go expire",
  expired: "This confirmation don expire. Load am again.",
};
export const caseText: Record<SupportLanguage, Record<CaseTextKey, string>> = { en, fr, pcm };
const states = new Map<string, CaseTextKey>([
  ["active", "active"],
  ["waiting_for_customer", "waitingForCustomer"],
  ["waiting_for_approval", "waitingForApproval"],
  ["waiting_for_external_result", "waitingForExternalResult"],
  ["human_owned", "humanOwned"],
  ["completed", "completed"],
  ["failed", "failed"],
  ["cancelled", "cancelled"],
]);
const engineering = new Map<string, CaseTextKey>([
  ["preparing", "engineeringPreparing"],
  ["engineering", "engineeringEngineering"],
  ["waiting_deployment", "engineeringWaitingDeployment"],
  ["verified", "engineeringVerified"],
  ["failed", "engineeringFailed"],
  ["cancelled", "engineeringCancelled"],
]);
export function caseCopy(language?: string | null) {
  const values = caseText[resolveSupportLanguage(language)];
  return {
    text: (key: CaseTextKey) => values[key],
    state: (value: string) => values[states.get(value) ?? "active"],
    engineering: (value?: string | null) => {
      const key = engineering.get(value ?? "");
      return key ? values[key] : undefined;
    },
  };
}
