import { AlertTriangle, Check, Copy, Database, Inbox, LoaderCircle, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { shortHex } from "@/types/registry";
import { explainError } from "@/services/transaction-errors";

export function Alert({ children, action, tone = "info" }: { children: ReactNode; action?: ReactNode; tone?: "info" | "warning" | "error" | "success" }) {
  const Icon = tone === "success" ? Check : tone === "info" ? Database : AlertTriangle;
  return <div className={"alert alert-" + tone} role={tone === "error" ? "alert" : "status"}>
    <Icon size={18} aria-hidden="true" /><div>{children}</div>{action && <div className="alert-action">{action}</div>}
  </div>;
}

export function EmptyState({ title, description, icon: Icon = Inbox, children }: {
  title: string; description?: string; icon?: LucideIcon; children?: ReactNode;
}) {
  return <div className="empty-state"><span><Icon size={23} aria-hidden="true" /></span><h3>{title}</h3>{description && <p>{description}</p>}{children}</div>;
}

export function Loading({ label = "Lecture du registre…" }: { label?: string }) {
  return <div className="loading" role="status"><LoaderCircle className="spinning" size={19} />{label}</div>;
}

export function QueryError({ error }: { error: Error }) {
  return <Alert tone="error">{explainError(error).message}</Alert>;
}

export function CopyValue({ value, label = "Copier", full = false }: { value: string; label?: string; full?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <span className="copy-value">
    <code title={value}>{full ? value : shortHex(value)}</code>
    <button type="button" className="icon-btn copy-btn" aria-label={label} title={label} onClick={() => {
      void Promise.resolve().then(() => navigator.clipboard.writeText(value)).then(() => setState("copied"), () => setState("failed"));
    }}>{state === "copied" ? <Check size={14} /> : <Copy size={14} />}</button>
    {state !== "idle" && <span className={state === "failed" ? "copy-error" : "sr-only"} role="status">{state === "copied" ? "Copié" : "Copie indisponible"}</span>}
  </span>;
}
