import { resolveSupportLanguage } from "./copy";

export type SupportCallTextKey =
  | "startCall"
  | "callTitle"
  | "answeredByAI"
  | "answeredByTeam"
  | "openNow"
  | "micUse"
  | "notRecorded"
  | "recorded"
  | "recordedDetail"
  | "startVoice"
  | "keepChatting"
  | "chatInstead"
  | "continueLabel"
  | "connectingTo"
  | "connecting"
  | "audioOnly"
  | "yourMic"
  | "change"
  | "hearYou"
  | "sayHello"
  | "onCall"
  | "onCallWith"
  | "assistantName"
  | "speaking"
  | "teamName"
  | "fromAI"
  | "you"
  | "assistant"
  | "liveCaptions"
  | "captionsOn"
  | "captionsOff"
  | "mute"
  | "unmute"
  | "share"
  | "stopShare"
  | "sharing"
  | "shareDetail"
  | "shareNote"
  | "endCall"
  | "cancelCall"
  | "minimise"
  | "talkToPerson"
  | "typeInstead"
  | "bringingPerson"
  | "bringingDetail"
  | "reconnecting"
  | "networkChanged"
  | "attempt"
  | "stillOnLine"
  | "continueInChat"
  | "chatStays"
  | "stillThere"
  | "silenceDetail"
  | "stayOnCall"
  | "callEnded"
  | "endedWith"
  | "summary"
  | "summaryPending"
  | "readTranscript"
  | "transcript"
  | "notRecordedEnded"
  | "recordedEnded"
  | "didHelp"
  | "yes"
  | "no"
  | "thanks"
  | "backToChat"
  | "dropped"
  | "soFar"
  | "callAgain"
  | "nobodyFree"
  | "rangTeam"
  | "ringWhenFree"
  | "inLine"
  | "pickTime"
  | "slotsNote"
  | "noSlots"
  | "bookedAt"
  | "bookedAsap"
  | "meanwhile"
  | "cancelCallback"
  | "elsewhereTitle"
  | "elsewhereDetail"
  | "stayInChat"
  | "moveHere"
  | "closedTitle"
  | "closedHours"
  | "closedDetail"
  | "bookCall"
  | "chatNow"
  | "callsClosed"
  | "unavailableTitle"
  | "unavailableDetail"
  | "signInTitle"
  | "signInDetail"
  | "rateLimitedTitle"
  | "rateLimited"
  | "waitMinutes"
  | "waitHour"
  | "waitHours"
  | "micBlockedTitle"
  | "micBlockedDetail"
  | "openSettings"
  | "startFailed"
  | "tryAgain"
  | "returnToCall"
  | "tapToOpen"
  | "callInProgress"
  | "and"
  | "stillHere"
  | "reply"
  | "isOnConversation"
  | "reconnectingAt"
  | "reconnectBody"
  | "speaker"
  | "mobileData"
  | "connectionLost"
  | "tryingFor"
  | "reminderEmail"
  | "close";
const callText: Record<SupportCallTextKey, readonly [string, string, string]> = {
  startCall: ["Start a call", "Démarrer un appel", "Start call"],
  callTitle: ["Call %@", "Appeler %@", "Call %@ now"],
  answeredByAI: ["%@’s AI assistant answers first. It can bring in a person from the team at any point.", "L’assistant IA de %@ répond en premier. Il peut faire venir une personne de l’équipe à tout moment.", "%@ AI assistant go answer first. E fit bring person from the team join anytime."],
  answeredByTeam: ["You’ll be connected to the team. If everyone is busy after %@ s, we’ll offer to call you back.", "Vous serez mis en relation avec l’équipe. Si tout le monde est occupé après %@ s, nous vous proposerons de vous rappeler.", "We go connect you to the team. If everybody busy after %@ s, we go offer to call you back."],
  openNow: ["Calls open now", "Appels ouverts", "Calls dey open now"],
  micUse: ["Uses your microphone. Voice only, no camera.", "Utilise votre micro. Voix seulement, sans caméra.", "E go use your microphone. Na voice only, no camera."],
  notRecorded: ["Calls aren’t recorded", "Les appels ne sont pas enregistrés", "We no dey record calls"],
  recorded: ["This call is recorded", "Cet appel est enregistré", "We dey record this call"],
  recordedDetail: ["%@ records calls for quality. The recording is encrypted and kept %@ days. You’ll also hear this at the start of the call.", "%@ enregistre les appels pour la qualité. L’enregistrement est chiffré et conservé %@ jours. Vous l’entendrez aussi au début de l’appel.", "%@ dey record calls for quality. The recording dey locked and we go keep am %@ days. You go hear this one too when the call start."],
  startVoice: ["Start voice call", "Démarrer l’appel vocal", "Start the voice call"],
  keepChatting: ["Keep chatting", "Continuer à discuter", "Continue to chat"],
  chatInstead: ["Chat instead", "Discuter plutôt", "Chat am instead"],
  continueLabel: ["Continue", "Continuer", "Go on"],
  connectingTo: ["Connecting to %@", "Connexion à %@", "E dey connect to %@"],
  connecting: ["Connecting", "Connexion", "E dey connect"],
  audioOnly: ["Audio only to keep the call clear on slow networks.", "Audio seulement pour garder un appel clair sur les réseaux lents.", "Na audio only so the call go clear even when network slow."],
  yourMic: ["Your microphone", "Votre micro", "Your mic"],
  change: ["Change", "Changer", "Change am"],
  hearYou: ["We can hear you", "On vous entend", "We fit hear you"],
  sayHello: ["Say something to test your microphone", "Dites quelque chose pour tester votre micro", "Talk small make we test your mic"],
  onCall: ["On a call · %@", "En appel · %@", "On call · %@"],
  onCallWith: ["On a call with %@", "En appel avec %@", "On call with %@"],
  assistantName: ["%@’s AI assistant", "Assistant IA de %@", "%@ AI assistant"],
  speaking: ["Speaking", "Parle", "E dey talk"],
  teamName: ["%@ team", "Équipe %@", "%@ team people"],
  fromAI: ["joined from the AI assistant", "arrivé depuis l’assistant IA", "join from the AI assistant"],
  you: ["You", "Vous", "You"],
  assistant: ["Assistant", "Assistant", "Assistant"],
  liveCaptions: ["Live captions", "Sous-titres en direct", "Live captions"],
  captionsOn: ["Captions on", "Sous-titres activés", "Captions dey on"],
  captionsOff: ["Captions off", "Sous-titres désactivés", "Captions don off"],
  mute: ["Mute microphone", "Couper le micro", "Off your mic"],
  unmute: ["Unmute microphone", "Réactiver le micro", "On your mic back"],
  share: ["Share this app’s screen", "Partager l’écran de cette app", "Share this app screen"],
  stopShare: ["Stop sharing", "Arrêter le partage", "Stop to share"],
  sharing: ["You’re sharing this app", "Vous partagez cette app", "You dey share this app"],
  shareDetail: ["%@ sees this app only, not other apps.", "%@ voit seulement cette app, pas les autres.", "%@ go see only this app, no other apps."],
  shareNote: ["Screen share shares this app only, not other apps.", "Le partage d’écran montre seulement cette app, pas les autres.", "Screen share na only this app, no other apps."],
  endCall: ["End call", "Raccrocher", "End the call"],
  cancelCall: ["Cancel call", "Annuler l’appel", "Cancel the call"],
  minimise: ["Back to chat, call keeps going", "Retour au chat, l’appel continue", "Go back to chat, call still dey go"],
  talkToPerson: ["Talk to a person", "Parler à une personne", "Talk to person"],
  typeInstead: ["Type instead", "Écrire plutôt", "Type am instead"],
  bringingPerson: ["Bringing in a person.", "Une personne arrive.", "We dey bring person come."],
  bringingDetail: ["They can see everything you’ve said and what the assistant checked.", "Elle voit tout ce que vous avez dit et ce que l’assistant a vérifié.", "Dem fit see everything wey you talk and wetin the assistant check."],
  reconnecting: ["Reconnecting", "Reconnexion", "E dey reconnect"],
  networkChanged: ["Your network changed", "Votre réseau a changé", "Your network don change"],
  attempt: ["Attempt %@ of %@ · audio only.", "Tentative %@ sur %@ · audio seulement.", "Try %@ of %@ · audio only."],
  stillOnLine: ["%@ is still on the line.", "%@ est toujours en ligne.", "%@ still dey the line."],
  continueInChat: ["Continue in chat", "Continuer dans le chat", "Continue for chat"],
  chatStays: ["Chat stays on this conversation.", "Le chat reste sur cette conversation.", "Chat go stay for this conversation."],
  stillThere: ["Are you still there?", "Vous êtes toujours là ?", "You still dey there?"],
  silenceDetail: ["We haven’t heard anything for a minute. Ending the call in %@ s.", "Nous n’avons rien entendu depuis une minute. Fin de l’appel dans %@ s.", "We never hear anything for one minute. Call go end in %@ s."],
  stayOnCall: ["Stay on the call", "Rester en ligne", "Stay for the call"],
  callEnded: ["Call ended", "Appel terminé", "Call don end"],
  endedWith: ["%@ with %@", "%@ avec %@", "%@ with %@"],
  summary: ["Summary", "Résumé", "Summary"],
  summaryPending: ["Writing the summary…", "Rédaction du résumé…", "We dey write the summary…"],
  readTranscript: ["Read the transcript", "Lire la transcription", "Read wetin we talk"],
  transcript: ["Transcript", "Transcription", "Transcript"],
  notRecordedEnded: ["Not recorded. The transcript stays in this conversation.", "Non enregistré. La transcription reste dans cette conversation.", "We no record am. The transcript go stay for this conversation."],
  recordedEnded: ["Recorded. Kept %@ days.", "Enregistré. Conservé %@ jours.", "We record am. We go keep am %@ days."],
  didHelp: ["Did this call help?", "Cet appel vous a-t-il aidé ?", "This call help you?"],
  yes: ["Yes", "Oui", "Yes"],
  no: ["No", "Non", "No"],
  thanks: ["Thanks for telling us.", "Merci de nous l’avoir dit.", "Thank you say you tell us."],
  backToChat: ["Back to chat", "Retour au chat", "Go back to chat"],
  dropped: ["We couldn’t reconnect the call after %@ tries, so we moved you to chat.", "Impossible de reconnecter l’appel après %@ essais, nous vous avons ramené au chat.", "We no fit reconnect the call after %@ tries, so we move you go chat."],
  soFar: ["So far on the call", "Jusqu’ici pendant l’appel", "Wetin happen for the call so far"],
  callAgain: ["Call again", "Rappeler", "Call am again"],
  nobodyFree: ["Nobody free right now", "Personne n’est libre", "Nobody free now"],
  rangTeam: ["We rang the %@ team for %@ s and everyone is on another call. We’ll call you instead.", "Nous avons appelé l’équipe %@ pendant %@ s et tout le monde est déjà en ligne. Nous vous rappellerons.", "We ring %@ team for %@ s and everybody dey another call. We go call you instead."],
  ringWhenFree: ["Ring me in the app when someone is free", "M’appeler dans l’app dès que quelqu’un est libre", "Ring me for the app when person free"],
  inLine: ["You’d be %@ in line", "Vous seriez %@ dans la file", "You go be %@ for line"],
  pickTime: ["Pick a time", "Choisir une heure", "Pick time"],
  slotsNote: ["Today, %@. Only times inside call hours.", "Aujourd’hui, %@. Seulement pendant les heures d’appel.", "Today, %@. Na only times inside call hours."],
  noSlots: ["No times left today.", "Plus de créneaux aujourd’hui.", "No time remain today."],
  bookedAt: ["We’ll ring this app at %@", "Nous appellerons cette app à %@", "We go ring this app by %@"],
  bookedAsap: ["We’ll ring this app when someone is free", "Nous appellerons cette app dès que quelqu’un est libre", "We go ring this app when person free"],
  meanwhile: ["Keep chatting here meanwhile.", "Continuez à discuter ici en attendant.", "Continue to chat here as you dey wait."],
  cancelCallback: ["Cancel callback", "Annuler le rappel", "Cancel the callback"],
  elsewhereTitle: ["You’re on this call on another device", "Vous êtes sur cet appel sur un autre appareil", "You dey this call for another device"],
  elsewhereDetail: ["You can only be on one %@ call at a time. Move it here and the other device hangs up its side. The person you’re talking to stays on.", "Vous ne pouvez être que sur un seul appel %@ à la fois. Déplacez-le ici et l’autre appareil raccroche de son côté. La personne avec qui vous parlez reste en ligne.", "You fit only dey one %@ call at a time. Move am here and the other device go hang up. The person wey you dey talk with go still dey."],
  stayInChat: ["Stay in chat", "Rester dans le chat", "Stay for chat"],
  moveHere: ["Move the call here", "Déplacer l’appel ici", "Move the call come here"],
  closedTitle: ["Calls are closed right now", "Les appels sont fermés pour le moment", "Calls don close for now"],
  closedHours: ["Calls open %@. Chat is open, and you can book a call for when we’re back.", "Les appels ouvrent %@. Le chat est ouvert, et vous pouvez réserver un appel pour notre retour.", "Calls dey open %@. Chat dey open, and you fit book call for when we come back."],
  closedDetail: ["Chat is open, and you can book a call for when we’re back.", "Le chat est ouvert, et vous pouvez réserver un appel pour notre retour.", "Chat dey open, and you fit book call for when we come back."],
  bookCall: ["Book a call", "Réserver un appel", "Book call"],
  chatNow: ["Chat now", "Discuter maintenant", "Chat am now"],
  callsClosed: ["Calls closed", "Appels fermés", "Calls don close"],
  unavailableTitle: ["Calls are unavailable right now", "Les appels sont indisponibles pour le moment", "Calls no dey available now"],
  unavailableDetail: ["Chat is open and we reply here.", "Le chat est ouvert et nous répondons ici.", "Chat dey open and we go reply here."],
  signInTitle: ["Sign in to call", "Connectez-vous pour appeler", "Sign in make you call"],
  signInDetail: ["%@ takes calls from signed-in customers. Sign in to your %@ account, or keep chatting.", "%@ prend les appels des clients connectés. Connectez-vous à votre compte %@, ou continuez à discuter.", "%@ dey take calls from customers wey sign in. Sign in to your %@ account, or continue to chat."],
  rateLimitedTitle: ["Too many calls", "Trop d’appels", "Calls don too much"],
  rateLimited: ["Try again in %@. Chat is open meanwhile.", "Réessayez dans %@. Le chat reste ouvert en attendant.", "Try again after %@. Chat dey open for now."],
  waitMinutes: ["%@ min", "%@ min", "%@ min"],
  waitHour: ["about 1 hour", "environ 1 heure", "about 1 hour"],
  waitHours: ["about %@ hours", "environ %@ heures", "about %@ hours"],
  micBlockedTitle: ["%@ can’t use your microphone", "%@ ne peut pas utiliser votre micro", "%@ no fit use your microphone"],
  micBlockedDetail: ["To talk to %@, turn on Microphone for %@ in Settings. You can still chat right now.", "Pour parler à %@, activez Micro pour %@ dans Réglages. Vous pouvez quand même discuter maintenant.", "To talk to %@, on Microphone for %@ for Settings. You fit still chat now."],
  openSettings: ["Open Settings", "Ouvrir Réglages", "Open Settings app"],
  startFailed: ["Couldn’t start the call. Try again.", "Impossible de démarrer l’appel. Réessayez.", "We no fit start the call. Try am again."],
  tryAgain: ["Try again", "Réessayer", "Try am again"],
  returnToCall: ["Return to call with %@, %@", "Revenir à l’appel avec %@, %@", "Go back to the call with %@, %@"],
  tapToOpen: ["%@ · tap to open the call", "%@ · touchez pour ouvrir l’appel", "%@ · tap make you open the call"],
  callInProgress: ["Call in progress", "Appel en cours", "Call dey go on"],
  and: ["and", "et", "and"],
  stillHere: ["%@ is still here.", "%@ est toujours là.", "%@ still dey here."],
  reply: ["Reply", "Répondre", "Reply am"],
  isOnConversation: ["%@ is on this conversation", "%@ suit cette conversation", "%@ dey this conversation"],
  reconnectingAt: ["Reconnecting · %@", "Reconnexion · %@", "E dey reconnect · %@"],
  reconnectBody: ["Attempt %@ of %@ · audio only. %@ is still on the line.", "Tentative %@ sur %@ · audio uniquement. %@ est toujours en ligne.", "Try %@ of %@ · na only audio. %@ still dey the line."],
  speaker: ["Speaker", "Haut-parleur", "Speaker"],
  mobileData: ["Your phone switched to mobile data", "Votre téléphone est passé aux données mobiles", "Your phone don switch to mobile data"],
  connectionLost: ["Connection lost", "Connexion perdue", "Connection don cut"],
  tryingFor: ["Trying for %@ more seconds.", "Nouvel essai pendant encore %@ secondes.", "We go try for %@ more seconds."],
  reminderEmail: ["We’ll also email you a reminder 10 min before", "Nous vous enverrons aussi un rappel par e-mail 10 min avant", "We go also email you reminder 10 min before"],
  close: ["Close", "Fermer", "Close"],
};

export function supportCallCopy(language?: string | null) {
  const index = { en: 0, fr: 1, pcm: 2 }[resolveSupportLanguage(language)];
  return (key: SupportCallTextKey, ...values: (string | number)[]) => {
    let text = callText[key][index];
    for (const value of values) text = text.replace("%@", () => String(value));
    return text;
  };
}
export function callWait(minutes: number, language?: string | null) {
  const copy = supportCallCopy(language);
  const whole = Math.max(1, minutes);
  if (whole < 60) return copy("waitMinutes", whole);
  const hours = Math.max(1, Math.round(whole / 60));
  return hours === 1 ? copy("waitHour") : copy("waitHours", hours);
}
export const supportCallTextKeys = Object.keys(callText) as SupportCallTextKey[];
export function supportCallTextShape(key: SupportCallTextKey) {
  return callText[key].map((text) => text.split("%@").length - 1);
}
export function callClock(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}
export function callDuration(seconds: number) {
  const value = Math.max(0, Math.floor(seconds)),
    whole = Math.floor(value / 60);
  return whole > 0 ? `${whole} min ${value % 60} s` : `${value % 60} s`;
}
export function callOrdinal(value: number, language?: string | null) {
  if (resolveSupportLanguage(language) === "fr") return value === 1 ? "1er" : `${value}e`;
  const tens = value % 100;
  if (tens >= 11 && tens <= 13) return `${value}th`;
  return `${value}${["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
}
