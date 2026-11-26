import { isError, type Interface } from "ethers";

const messages: Record<string, string> = {
  IssueNotFound: "Le signalement est introuvable.",
  ExternalIdNotFound: "L’identifiant importé est introuvable.",
  AccessControlUnauthorizedAccount: "Ce compte ne possède pas le rôle requis.",
  UnauthorizedIntervention: "Ce portefeuille ne peut pas intervenir sur ce signalement.",
  InvalidTransition: "Le statut a changé ou cette transition est interdite. Actualisez le dossier.",
  InvalidInitialStatus: "Un signalement importé doit commencer au statut Signalé.",
  InvalidExternalId: "Identifiant externe invalide ou réservé.",
  TeamInactive: "Cette équipe ne possède pas de rôle actif.",
  TeamNotRegistered: "Enregistrez cette équipe avant de lui attribuer le rôle.",
  TeamAlreadyRegistered: "Cette équipe est déjà enregistrée.",
  InvalidWallet: "L’adresse doit être un portefeuille non nul.",
  InvalidBatchSize: "Ce lot dépasse la taille autorisée par le contrat.",
  LastAdministrator: "Le dernier administrateur doit rester actif.",
  UnsupportedRole: "Ce rôle n’est pas géré par le registre.",
};

export function explainError(error: unknown, contractInterface?: Interface): { rejected: boolean; message: string } {
  const failure = error as {
    code?: string | number; shortMessage?: string; message?: string; data?: unknown;
    info?: { error?: { data?: unknown; code?: number } };
    revert?: { name?: string; args?: readonly unknown[] } | null;
  } | null;
  if (failure?.code === "ACTION_REJECTED" || Number(failure?.code) === 4001 || Number(failure?.info?.error?.code) === 4001) {
    return { rejected: true, message: "Transaction ou demande annulée dans le portefeuille." };
  }
  if (failure?.code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(failure?.message ?? "")) {
    return { rejected: false, message: "Solde ETH insuffisant. Utilisez un compte préfinancé de Hardhat." };
  }

  let decoded = failure?.revert;
  if (!decoded && contractInterface) {
    const raw = failure?.data ?? failure?.info?.error?.data;
    const data = typeof raw === "string" ? raw : (raw as { data?: string } | null | undefined)?.data;
    if (data) {
      try { decoded = contractInterface.parseError(data); } catch { /* Fall back to the provider message. */ }
    }
  }
  const name = decoded?.name || Object.keys(messages).find((entry) => failure?.message?.includes(entry));
  if (name === "DuplicateExternalId" || failure?.message?.includes("DuplicateExternalId")) {
    return { rejected: false, message: "Identifiant déjà enregistré" + (decoded?.args?.[0] ? " : " + decoded.args[0] : ".") };
  }
  if (name === "InvalidField" || failure?.message?.includes("InvalidField")) {
    return { rejected: false, message: "Le contrat a refusé un champ" + (decoded?.args?.[0] ? " : " + decoded.args[0] : ".") };
  }
  if (name && messages[name]) return { rejected: false, message: messages[name] };
  if (failure?.code === "NETWORK_ERROR" || failure?.code === "SERVER_ERROR" || failure?.code === "TIMEOUT" ||
      /fetch failed|Failed to fetch|could not detect network|ECONNREFUSED|NetworkError/i.test(failure?.message ?? "")) {
    return { rejected: false, message: "Le réseau Hardhat Local est inaccessible. Vérifiez le nœud RPC." };
  }
  if (isError(error, "CALL_EXCEPTION")) return { rejected: false, message: "L’opération a été refusée par le contrat." };
  return { rejected: false, message: failure?.shortMessage || failure?.message || "La transaction a échoué." };
}
