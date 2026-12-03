"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { movePledge, restorePledge, withdrawPledge } from "@/app/[locale]/admin/(protected)/novac/priliv/actions";

export interface PledgeDestination {
  /** "fundraiser:<id>" or "campaign:<id>". */
  value: string;
  label: string;
}

const small = "rounded-lg border-[1.5px] border-line px-2.5 py-1 text-[13px] font-semibold transition-colors hover:border-sea hover:text-sea disabled:opacity-60";

/**
 * What staff can do with a pending pledge besides matching it: move it to
 * the page it was meant for, or withdraw it. Both ask once before acting.
 */
export function PledgeActions({ donationId, current, destinations }: { donationId: string; current: string; destinations: PledgeDestination[] }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [open, setOpen] = useState<"" | "move" | "withdraw">("");
  const [to, setTo] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "moved" | "withdrawn" | "error">("idle");
  const choices = destinations.filter((d) => d.value !== current);

  const run = async (action: () => Promise<{ ok: boolean }>, done: "moved" | "withdrawn") => {
    setState("busy");
    const result = await action().catch(() => ({ ok: false }));
    setState(result.ok ? done : "error");
    if (result.ok) {
      setOpen("");
      router.refresh();
    }
  };
  const move = () => {
    const [kind, id] = to.split(":");
    if ((kind !== "fundraiser" && kind !== "campaign") || !id) return;
    void run(() => movePledge({ donationId, to: { kind, id } }), "moved");
  };

  if (state === "moved") return <span className="text-[13px] font-semibold text-sea">{t("pledgeMoved")}</span>;
  if (state === "withdrawn") return <span className="text-[13px] font-semibold text-sea">{t("pledgeWithdrawn")}</span>;

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {open === "move" ? (
        <>
          <label className="sr-only" htmlFor={`move-${donationId}`}>{t("pledgeMoveTo")}</label>
          <select id={`move-${donationId}`} value={to} onChange={(event) => setTo(event.target.value)} className="max-w-[15rem] rounded-lg border-[1.5px] border-line bg-paper px-2.5 py-1.5 text-[13.5px] outline-none focus:border-sea">
            <option value="">{t("pledgeMoveTo")}</option>
            {choices.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          <button type="button" disabled={state === "busy" || to === ""} onClick={move} className="rounded-lg bg-sea px-3 py-1.5 text-[13px] font-bold text-paper hover:bg-sea-2 disabled:opacity-50">
            {t("pledgeMoveConfirm")}
          </button>
          <button type="button" onClick={() => setOpen("")} className="text-[13px] font-semibold text-black/60 hover:text-black">{t("cancel")}</button>
        </>
      ) : open === "withdraw" ? (
        <>
          <button type="button" disabled={state === "busy"} onClick={() => void run(() => withdrawPledge({ donationId }), "withdrawn")} className="rounded-lg bg-red px-3 py-1.5 text-[13px] font-bold text-paper hover:bg-red-dark disabled:opacity-50">
            {t("pledgeWithdrawConfirm")}
          </button>
          <button type="button" onClick={() => setOpen("")} className="text-[13px] font-semibold text-black/60 hover:text-black">{t("cancel")}</button>
        </>
      ) : (
        <>
          <button type="button" disabled={choices.length === 0} onClick={() => { setOpen("move"); setState("idle"); }} className={small}>{t("pledgeMove")}</button>
          <button type="button" onClick={() => { setOpen("withdraw"); setState("idle"); }} className={small}>{t("pledgeWithdraw")}</button>
        </>
      )}
      {state === "error" ? <span role="alert" className="text-[13px] font-semibold text-red-dark">{t("actionError")}</span> : null}
    </span>
  );
}

/** For a pledge withdrawn by mistake: back to pending. */
export function RestorePledgeButton({ donationId }: { donationId: string }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const restore = async () => {
    setState("busy");
    const result = await restorePledge({ donationId }).catch(() => ({ ok: false }));
    setState(result.ok ? "done" : "error");
    if (result.ok) router.refresh();
  };
  if (state === "done") return <span className="text-[13px] font-semibold text-sea">{t("pledgeRestored")}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={state === "busy"} onClick={restore} className={small}>{t("pledgeRestore")}</button>
      {state === "error" ? <span role="alert" className="text-[13px] font-semibold text-red-dark">{t("actionError")}</span> : null}
    </span>
  );
}
