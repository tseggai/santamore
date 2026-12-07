"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { deleteEvents, setEventPublished, setEventsPublished } from "@/app/[locale]/admin/(protected)/dogadjaji/actions";
import { EventForm, type EventFormValues, type Option } from "@/components/admin/EventForm";
import type { GalleryAdminItem } from "@/components/admin/GalleryManager";
import type { PerkChallengeAdminRow } from "@/components/admin/OffersPanel";
import { Chip, DataTable, Thumb, bulkButton, iconButton, type Column } from "@/components/console/DataTable";
import { ExternalIcon, EyeIcon } from "@/components/Icons";
import { StravaWebhookButton } from "@/components/admin/StravaWebhookPanel";
import { PageHeader } from "@/components/console/PageHeader";
import { SidePanel } from "@/components/console/SidePanel";
import { useDialog } from "@/components/console/useDialog";
import { TestFlagButtons } from "@/components/admin/TestFlagButtons";
import { EventPeekPanel, type PeekKind } from "@/components/admin/EventPeekPanel";
import type { EventLinked } from "@/lib/event-linked";
import type { WebhookStatus } from "@/app/[locale]/admin/(protected)/izazovi/actions";
import { galleryImageUrl } from "@/lib/storage";
import { Link } from "@/i18n/navigation";

export interface EventListRow extends EventFormValues {
  id: string;
  /** Made in test mode, or marked as test afterwards (migration 0055/0056). */
  is_test?: boolean;
  /** Over (its end has passed): listed with the past events, apart from the current ones. */
  ended: boolean;
  /** Heads coming: uncancelled registrations, guests included, plus RSVPs without one. */
  going: number;
  /** Published pages of the event's cause (pages belong to causes), and the drafts beside them. */
  pages: number;
  pagesDraft: number;
  teams: number;
  offers: PerkChallengeAdminRow[];
  gallery: GalleryAdminItem[];
}

const KINDS = ["race", "challenge", "social"] as const;
const countButton = "rounded px-1.5 py-0.5 font-mono tabular-nums underline underline-offset-2 hover:bg-mist-2 hover:text-sea";

/**
 * Event list: one row per event, the row opens the editor in the panel. It
 * opens on the current events, drafts and live, soonest first; the ones
 * that are over are a click away under Past, latest first, so last season
 * never sits among this week's. The status is the switch: click Live to
 * unpublish, Draft to publish.
 */
export function EventsManager({
  events,
  linked,
  chapters,
  campaigns,
  supporters,
  webhook,
  dateLabels,
  title,
  lead,
  initialOpenId = "",
  canManage = false,
}: {
  /** Left out inside the section: the layout draws the title, the actions go up to it. */
  title?: string;
  lead?: string;
  /** An event to open straight away, e.g. from the Photos overview. */
  initialOpenId?: string;
  /** Admin: deleting and the test flag are theirs (delete_event, set_record_test). */
  canManage?: boolean;
  events: EventListRow[];
  /** The rows behind the counts, for the quick look. */
  linked: EventLinked;
  chapters: Option[];
  campaigns: Option[];
  supporters: Option[];
  webhook: WebhookStatus;
  /** Pre-formatted starts_at per event id (server-side Intl). */
  dateLabels: Record<string, string>;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const [open, setOpen] = useState<"" | "new" | string>(events.some((e) => e.id === initialOpenId) ? initialOpenId : "");
  const [busy, setBusy] = useState<string | null>(null);
  const openEvent = events.find((candidate) => candidate.id === open) ?? null;

  const [scope, setScope] = useState<"current" | "past">(openEvent?.ended ? "past" : "current");
  const shown = events
    .filter((event) => event.ended === (scope === "past"))
    .sort((a, b) => ((a.starts_at ?? "") < (b.starts_at ?? "") ? -1 : 1) * (scope === "past" ? -1 : 1));
  const statusOf = (event: EventListRow) => (!event.is_published ? "draft" : event.ended ? "past" : "live");

  const togglePublished = async (event: EventListRow) => {
    // Taking an event off the site is asked about; putting one on is the point of the click.
    if (event.is_published && !(await dialog.confirm(t("evUnpublishConfirm", { name: event.name }), { confirmLabel: t("galleryUnpublish") }))) return;
    setBusy(event.id);
    await setEventPublished({ id: event.id, published: !event.is_published }).catch(() => null);
    setBusy(null);
    router.refresh();
  };
  const bulkPublish = async (ids: string[], published: boolean, clear: () => void) => {
    setBusy("bulk");
    await setEventsPublished({ ids, published }).catch(() => null);
    setBusy(null);
    clear();
    router.refresh();
  };
  // Deleting is for an event added by mistake; the database refuses one
  // with pages, teams, donations or paid registrations and says why.
  const [notice, setNotice] = useState<string[]>([]);
  const dialog = useDialog();
  // A count opens what it stands for in the slide-over; the list stays put.
  const [peek, setPeek] = useState<{ kind: PeekKind; eventId: string; eventName: string; campaignId: string | null } | null>(null);
  const isTest = (id: string) => Boolean(events.find((e) => e.id === id)?.is_test);
  const remove = async (ids: string[], clear: () => void) => {
    if (!(await dialog.confirm(t("evDeleteConfirm", { count: ids.length })))) return;
    setBusy("bulk");
    setNotice([]);
    const result = await deleteEvents({ ids }).catch(() => null);
    setBusy(null);
    if (!result?.ok) {
      await dialog.alert(t("actionError"), result?.detail);
      return;
    }
    setNotice(result.blocked.map((b) => t("evDeleteBlocked", { name: b.name, reason: t(`evDeleteReason_${b.reason}`, { count: b.count }) })));
    clear();
    if (ids.includes(open) && !result.blocked.length) setOpen("");
    router.refresh();
  };

  const columns: Column<EventListRow>[] = [
    {
      key: "name",
      header: t("table.colName"),
      cell: (e) => <span className="block max-w-[260px] truncate font-semibold">{e.name}</span>,
      sort: (e) => e.name,
    },
    {
      key: "kind",
      header: t("table.colKind"),
      cell: (e) => <Chip>{t(`evKind_${e.kind}`)}</Chip>,
      sort: (e) => e.kind,
      filter: {
        options: KINDS.map((kind) => ({ value: kind, label: t(`evKind_${kind}`) })),
        match: (e, value) => e.kind === value,
      },
    },
    {
      key: "status",
      header: t("table.colStatus"),
      cell: (e) => (
        <span className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy === e.id}
            onClick={() => void togglePublished(e)}
            title={e.is_published ? t("evStatusLiveHint") : t("evStatusDraftHint")}
            aria-label={`${e.name}: ${e.is_published ? t("evStatusLiveHint") : t("evStatusDraftHint")}`}
            className="rounded-full transition-opacity hover:opacity-75 disabled:opacity-40"
          >
            {statusOf(e) === "live" ? <Chip tone="sea">{t("postLive")}</Chip> : statusOf(e) === "past" ? <Chip tone="ink">{t("evPast")}</Chip> : <Chip>{t("postDraft")}</Chip>}
          </button>
          {e.is_test ? <Chip tone="red">{t("testChip")}</Chip> : null}
        </span>
      ),
      sort: (e) => statusOf(e),
      filter: {
        options: [
          { value: scope === "past" ? "past" : "live", label: scope === "past" ? t("evPast") : t("postLive") },
          { value: "draft", label: t("postDraft") },
        ],
        match: (e, value) => statusOf(e) === value,
      },
    },
    {
      key: "date",
      header: t("table.colDate"),
      cell: (e) => <span className="font-mono tabular-nums text-black/70">{dateLabels[e.id]}</span>,
      sort: (e) => e.starts_at,
    },
    {
      key: "venue",
      header: t("table.colVenue"),
      cell: (e) => <span className="block max-w-[180px] truncate text-black/60">{e.venue ?? "—"}</span>,
      sort: (e) => e.venue,
    },
    {
      key: "going",
      header: t("table.colGoing"),
      align: "center",
      cell: (e) => <button type="button" onClick={() => setPeek({ kind: "going", eventId: e.id, eventName: e.name, campaignId: e.campaign_id ?? null })} className={countButton}>{e.going}</button>,
      sort: (e) => e.going,
    },
  ];

  return (
    <div className="space-y-4">
      {dialog.element}
      <EventPeekPanel peek={peek} linked={linked} onClose={() => setPeek(null)} />
      <PageHeader
        title={title}
        lead={lead}
        action={
          <span className="flex flex-wrap items-center gap-2">
            <StravaWebhookButton webhook={webhook} />
            <button type="button" onClick={() => setOpen("new")} className="rounded-lg bg-red px-4 py-2.5 text-[14.5px] font-bold text-paper transition-colors hover:bg-red-dark">
              + {t("evNew")}
            </button>
          </span>
        }
      />
      <SidePanel
        open={open !== ""}
        title={open === "new" ? t("evNew") : (openEvent?.name ?? "")}
        onClose={() => setOpen("")}
        wide
      >
        <EventForm
          key={openEvent ? `${open}:row` : open}
          event={openEvent}
          chapters={chapters}
          campaigns={campaigns}
          supporters={supporters}
          offers={openEvent?.offers}
          gallery={openEvent?.gallery}
          onDone={() => setOpen("")}
          extra={openEvent ? (
            <>
              <Link href={`/admin/dogadjaji/foto?event=${openEvent.id}`} className="rounded-lg bg-paper px-3 py-2 text-[14px] font-semibold transition-colors hover:bg-mist-2">
                {t("eventsTabPhotoBooth")}
              </Link>
              {canManage ? <TestFlagButtons kind="event" ids={[openEvent.id]} isTest={isTest} disabled={busy === "bulk"} className="rounded-lg bg-paper px-3 py-2 text-[14px] font-semibold transition-colors hover:bg-mist-2 disabled:opacity-60" /> : null}
              {canManage ? (
                <button type="button" disabled={busy === "bulk"} onClick={() => void remove([openEvent.id], () => undefined)} className="rounded-lg px-3 py-2 text-[14px] font-semibold text-red-dark transition-colors hover:bg-mist-2 disabled:opacity-60">
                  {t("evDelete")}
                </button>
              ) : null}
            </>
          ) : null}
          onCreated={(id) => setOpen(id)}
        />
      </SidePanel>

      {notice.length > 0 ? (
        <div role="alert" className="mb-4 rounded-lg bg-mist px-4 py-3 text-[14px] font-semibold text-red-dark">
          {notice.map((line) => <p key={line}>{line}</p>)}
        </div>
      ) : null}
      <DataTable
        key={scope}
        rows={shown}
        getId={(e) => e.id}
        columns={columns}
        leading={(e) => <Thumb src={galleryImageUrl(e.cover_path ?? null)} initial={e.name.charAt(0).toUpperCase()} />}
        onOpen={(e) => setOpen(e.id)}
        searchText={(e) => `${e.name} ${e.slug} ${e.venue ?? ""}`}
        emptyLabel={scope === "past" ? t("evEmptyPast") : t("regNoEvents")}
        filterSlot={
          <div role="group" aria-label={t("regScope")} className="order-first flex w-full gap-1.5 sm:w-auto">
            {(["current", "past"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => setScope(value)}
                className={`flex-1 rounded-lg px-3.5 py-2 text-[14px] font-semibold transition-colors sm:flex-none ${scope === value ? "bg-sea text-paper" : "bg-mist hover:bg-mist-2"}`}
              >
                {value === "current" ? t("scopeCurrent") : t("scopePast")}
              </button>
            ))}
          </div>
        }
        card={(e) => (
          <>
            <span className="block font-semibold">{e.name}</span>
            <span className="mt-0.5 block font-mono text-[13.5px] tabular-nums text-black/65">{dateLabels[e.id]}</span>
            {e.venue ? <span className="block text-[14px] text-black/60">{e.venue}</span> : null}
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button type="button" disabled={busy === e.id} onClick={() => void togglePublished(e)} aria-label={`${e.name}: ${e.is_published ? t("evStatusLiveHint") : t("evStatusDraftHint")}`} className="rounded-full disabled:opacity-40">
                {statusOf(e) === "live" ? <Chip tone="sea">{t("postLive")}</Chip> : statusOf(e) === "past" ? <Chip tone="ink">{t("evPast")}</Chip> : <Chip>{t("postDraft")}</Chip>}
              </button>
              <Chip>{t(`evKind_${e.kind}`)}</Chip>
              <span className="text-[13.5px] text-black/60">{t("table.colGoing")}: <span className="font-mono tabular-nums">{e.going}</span></span>
            </span>
          </>
        )}
        rowActions={(e) => (
          <>
            {e.is_published ? (
              <Link href={`/dogadjaji/${e.slug}`} target="_blank" className={iconButton} aria-label={t("table.view")} title={t("table.view")}>
                <ExternalIcon />
              </Link>
            ) : (
              <button type="button" onClick={() => setOpen(e.id)} className={iconButton} aria-label={t("previewShow")} title={t("previewShow")}>
                <EyeIcon />
              </button>
            )}
          </>
        )}
        bulkActions={(ids, clear) => (
          <>
            <button type="button" disabled={busy === "bulk"} onClick={() => bulkPublish(ids, true, clear)} className={bulkButton}>{t("galleryPublish")}</button>
            <button type="button" disabled={busy === "bulk"} onClick={() => bulkPublish(ids, false, clear)} className={bulkButton}>{t("galleryUnpublish")}</button>
            {canManage ? <TestFlagButtons kind="event" ids={ids} isTest={isTest} clear={clear} disabled={busy === "bulk"} /> : null}
            {canManage ? <button type="button" disabled={busy === "bulk"} onClick={() => remove(ids, clear)} className={bulkButton}>{t("evDelete")}</button> : null}
          </>
        )}
      />
    </div>
  );
}
