"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";

import { useDialog } from "@/components/console/useDialog";
import { MailIcon } from "@/components/Icons";
import { MESSAGE_BODY_MAX, MESSAGE_RECIPIENTS_MAX, MESSAGE_SUBJECT_MAX, type MessageDraft } from "@/lib/registrations";

/** A message to start from, as the composer offers it under "Template". */
export interface ComposerTemplate extends MessageDraft {
  key: string;
  label: string;
}

export interface ComposerOutcome {
  ok: boolean;
  sent: number;
  skipped: number;
}

const field = "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3.5 py-3 text-[16px] outline-none focus:border-sea";

/**
 * The message staff write by hand, ready to change: one email to each
 * person, their own details filled in where the text names a {field}.
 * With more than one template, picking another replaces the text (it asks
 * first when something was changed). `children` sits above the message:
 * the list of who gets it, where the screen has no list of its own.
 */
export function MessageComposer({
  total,
  reachable,
  who,
  templates,
  hint,
  send,
  onDone,
  onClose,
  children,
}: {
  /** How many were chosen, and how many of them can be written to. */
  total: number;
  reachable: number;
  /** The line that says who gets it and who is left out. */
  who: string;
  templates: ComposerTemplate[];
  /** Which {fields} are filled in for each person. */
  hint: string;
  send: (message: MessageDraft) => Promise<ComposerOutcome | null>;
  onDone?: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations("admin");
  const dialog = useDialog();
  const id = useId();
  const [active, setActive] = useState(templates[0]?.key ?? "");
  const [subject, setSubject] = useState(templates[0]?.subject ?? "");
  const [body, setBody] = useState(templates[0]?.body ?? "");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [result, setResult] = useState<{ sent: number; skipped: number } | null>(null);
  const tooMany = total > MESSAGE_RECIPIENTS_MAX;

  const pick = async (template: ComposerTemplate) => {
    if (template.key === active) return;
    const from = templates.find((candidate) => candidate.key === active);
    const changed = !from || subject !== from.subject || body !== from.body;
    if (changed && !(await dialog.confirm(t("regTemplateReplace")))) return;
    setActive(template.key);
    setSubject(template.subject);
    setBody(template.body);
  };

  const submit = async () => {
    setState("busy");
    const outcome = await send({ subject, body }).catch(() => null);
    if (!outcome || !outcome.ok) {
      setState("failed");
      return;
    }
    setState("idle");
    setResult({ sent: outcome.sent, skipped: outcome.skipped });
    onDone?.();
  };

  if (result) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg bg-mist px-4 py-3 text-[15.5px]">
          <span className="font-bold">{t("regMessageDone", { sent: result.sent })}</span>
          {result.skipped > 0 ? <span className="block text-[14.5px] text-black/65">{t("regMessageSkipped", { skipped: result.skipped })}</span> : null}
        </p>
        <button type="button" onClick={onClose} className="inline-flex h-12 items-center rounded-lg bg-ink px-5 text-[15.5px] font-bold text-paper">{t("panelClose")}</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {dialog.element}
      {children}
      <p className="text-[14.5px] leading-relaxed text-black/65">{who}</p>
      {templates.length > 1 ? (
        <div role="group" aria-labelledby={`${id}-template`}>
          <p id={`${id}-template`} className="text-[14px] font-semibold">{t("regTemplate")}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {templates.map((template) => (
              <button
                key={template.key}
                type="button"
                aria-pressed={template.key === active}
                onClick={() => void pick(template)}
                className={`rounded-lg px-3.5 py-2 text-[14.5px] font-semibold transition-colors ${
                  template.key === active ? "bg-sea text-paper" : "bg-paper hover:bg-mist-2 hover:text-sea"
                }`}
              >
                {template.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div>
        <label htmlFor={`${id}-subject`} className="text-[14px] font-semibold">{t("regMessageSubject")}</label>
        <input id={`${id}-subject`} type="text" value={subject} maxLength={MESSAGE_SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor={`${id}-body`} className="text-[14px] font-semibold">{t("regMessageBody")}</label>
        <textarea id={`${id}-body`} rows={12} value={body} maxLength={MESSAGE_BODY_MAX} onChange={(e) => setBody(e.target.value)} aria-describedby={`${id}-hint`} className={`${field} leading-relaxed`} />
        <p id={`${id}-hint`} className="mt-1 text-[14px] leading-relaxed text-black/60">{hint}</p>
      </div>
      {tooMany ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("regMessageTooMany", { max: MESSAGE_RECIPIENTS_MAX })}</p> : null}
      {state === "failed" ? <p role="alert" className="text-[14px] font-semibold text-red-dark">{t("regMessageFailed")}</p> : null}
      <button
        type="button"
        disabled={state === "busy" || reachable === 0 || tooMany || !subject.trim() || !body.trim()}
        onClick={() => void submit()}
        className="inline-flex h-12 items-center gap-2 rounded-lg bg-red px-6 text-[15.5px] font-bold text-paper transition-colors hover:bg-red-dark disabled:opacity-40"
      >
        <MailIcon />
        {state === "busy" ? t("regMessageSending") : t("regMessageSend", { count: reachable })}
      </button>
    </div>
  );
}
