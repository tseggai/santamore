"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";

import {
  addGalleryItems,
  deleteGalleryItem,
  reorderGalleryItems,
  setGalleryPublished,
} from "@/app/[locale]/admin/(protected)/sadrzaj/actions";
import { SidePanel } from "@/components/console/SidePanel";
import { useDialog } from "@/components/console/useDialog";
import { moveGroup, moveToEdge, rangeBetween } from "@/lib/gallery-order";
import { downscaleToJpeg } from "@/lib/images";
import { galleryImageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";

export interface GalleryAdminItem {
  id: string;
  storage_path: string;
  caption: string | null;
  credit: string | null;
  is_published: boolean;
  event_id: string | null;
  campaign_id?: string | null;
}

/** Where a batch belongs: an event, a cause, or nothing (loose photos). */
export interface GalleryScope {
  eventId?: string;
  campaignId?: string;
}

type State = "idle" | "busy" | "error";

const inputClass =
  "mt-1 w-full rounded-lg border-[1.5px] border-line bg-paper px-3 py-2.5 text-[15px] outline-none focus:border-sea";

const selectionButton =
  "rounded-lg bg-paper px-3 py-1.5 text-[14px] font-semibold transition-colors hover:bg-mist-2 disabled:opacity-50";

function subscribeReducedMotion(notify: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Tiles slide out of the way of a dragged photo, unless the visitor asked for less motion. */
function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/**
 * One photo in the grid, and nothing but the photo: publish and delete sit
 * on it. The picture is the drag handle (mouse, long press or keyboard); a
 * tap on it, or on the tick in its corner, selects it, and a selection
 * travels together when any photo in it is dragged.
 */
function GalleryTile({
  item,
  position,
  total,
  sortable,
  selected,
  travelling,
  busy,
  reducedMotion,
  onSelect,
  onToggle,
  onRemove,
}: {
  item: GalleryAdminItem;
  position: number;
  total: number;
  sortable: boolean;
  selected: boolean;
  /** Part of the selection being dragged, but not the photo under the pointer. */
  travelling: boolean;
  busy: boolean;
  reducedMotion: boolean;
  onSelect: (id: string, range: boolean) => void;
  onToggle: (item: GalleryAdminItem) => void;
  onRemove: (item: GalleryAdminItem) => void;
}) {
  const t = useTranslations("admin");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !sortable,
    transition: reducedMotion ? null : undefined,
    attributes: { roleDescription: t("galleryDragRole") },
  });
  const src = galleryImageUrl(item.storage_path);
  const handle = sortable ? { ...attributes, ...listeners, "aria-label": t("galleryDragHandle", { position, total }) } : {};

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative overflow-hidden rounded-lg bg-mist ${selected ? "ring-[3px] ring-sea" : ""} ${
        isDragging ? "opacity-30" : travelling ? "opacity-50" : ""
      }`}
    >
      <div
        {...handle}
        // A tap or a click ticks the photo; only a drag (or a long press) lifts it.
        onClick={sortable ? (event) => onSelect(item.id, event.shiftKey) : undefined}
        // A long press lifts the photo; it must not also open the browser's image menu.
        onContextMenu={(event) => {
          if (sortable && (event.nativeEvent as PointerEvent).pointerType === "touch") event.preventDefault();
        }}
        className={
          sortable
            ? "block cursor-grab touch-manipulation select-none [-webkit-touch-callout:none] focus-visible:outline focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-sea"
            : "block"
        }
      >
        {src ? (
          <Image
            src={src}
            alt={item.caption ?? ""}
            width={400}
            height={300}
            draggable={false}
            className={`aspect-[4/3] w-full bg-mist object-cover ${item.is_published ? "" : "opacity-55"}`}
          />
        ) : (
          <div className="aspect-[4/3] w-full bg-mist-2" />
        )}
      </div>
      {sortable ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={t("gallerySelectPhoto", { position })}
          onClick={(event) => onSelect(item.id, event.shiftKey)}
          className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-[14px] font-bold leading-none transition-colors ${
            selected ? "bg-sea text-paper" : "bg-paper/85 text-transparent hover:text-black/40"
          }`}
        >
          ✓
        </button>
      ) : null}
      {/* On the photo, out of the drag handle: a press on a button is never the start of a drag. */}
      <div className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggle(item)}
          className={`rounded-md px-2 py-1 text-[12px] font-semibold leading-tight transition-colors disabled:opacity-50 ${
            item.is_published ? "bg-paper/90 hover:bg-paper" : "bg-sea text-paper hover:bg-sea-2"
          }`}
        >
          {item.is_published ? t("galleryUnpublish") : t("galleryPublish")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onRemove(item)}
          className="rounded-md bg-paper/90 px-2 py-1 text-[12px] font-semibold leading-tight text-red-dark transition-colors hover:bg-paper disabled:opacity-50"
        >
          {t("galleryDelete")}
        </button>
      </div>
    </li>
  );
}

/**
 * Photos of one event or cause (or the loose ones on the Content screen):
 * batch upload (downscaled client-side), publish/take-down and their order.
 * The grid shows the order visitors see; drag a photo to move it, or tick
 * several and drag one to move them together. Deleting removes the file
 * too — consent withdrawal must be total. Inline inside a form panel, or
 * behind an "Add photos" button that opens its own panel.
 */
export function GalleryManager({
  items,
  scope = {},
  inline = false,
}: {
  items: GalleryAdminItem[];
  scope?: GalleryScope;
  inline?: boolean;
}) {
  const t = useTranslations("admin");
  const router = useRouter();
  const dialog = useDialog();
  const [paths, setPaths] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(inline);
  const dndId = useId();
  const reducedMotion = useReducedMotion();
  const [picked, setPicked] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);
  const [orderError, setOrderError] = useState(false);
  // A dropped order shows at once and holds until the server's own order arrives.
  const [pending, setPending] = useState<{ from: string; ids: string[] } | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A long press lifts a photo; a plain swipe still scrolls the panel.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const byId = new Map(items.map((item) => [item.id, item]));
  const serverIds = items.map((item) => item.id);
  const serverKey = serverIds.join(",");
  const held = pending && (saving > 0 || pending.from === serverKey) ? pending.ids.filter((id) => byId.has(id)) : null;
  const orderIds = held ? [...held, ...serverIds.filter((id) => !held.includes(id))] : serverIds;
  const ordered = orderIds.map((id) => byId.get(id) as GalleryAdminItem);
  const selected = picked.filter((id) => byId.has(id));
  const sortable = items.length > 1;
  const activeItem = activeId ? byId.get(activeId) : undefined;
  const dragCount = activeId && selected.includes(activeId) ? selected.length : 1;

  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length === 0) return;
    setUploading(true);
    const supabase = createClient();
    const uploaded: string[] = [];
    for (const file of files) {
      try {
        const blob = await downscaleToJpeg(file, 2000);
        const path = `photos/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage
          .from("gallery")
          .upload(path, blob, { contentType: "image/jpeg" });
        if (!error) uploaded.push(path);
      } catch {
        // skip unreadable file, keep the batch going
      }
    }
    setPaths((existing) => [...existing, ...uploaded]);
    setUploading(false);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (paths.length === 0) return;
    const form = new FormData(event.currentTarget);
    setState("busy");
    const result = await addGalleryItems({
      eventId: scope.eventId ?? null,
      campaignId: scope.campaignId ?? null,
      caption: String(form.get("caption") ?? ""),
      credit: String(form.get("credit") ?? ""),
      publish: form.get("publish") === "on",
      paths,
    }).catch(() => ({ ok: false }));
    if (result.ok) {
      setPaths([]);
      setState("idle");
      (event.target as HTMLFormElement).reset?.();
      router.refresh();
      if (!inline) setOpen(false);
    } else {
      setState("error");
    }
  };

  const toggle = async (item: GalleryAdminItem) => {
    setRowBusy(item.id);
    await setGalleryPublished({ itemId: item.id, published: !item.is_published }).catch(
      () => ({ ok: false }),
    );
    setRowBusy(null);
    router.refresh();
  };

  const remove = async (item: GalleryAdminItem) => {
    if (!(await dialog.confirm(t("galleryDeleteConfirm")))) return;
    setRowBusy(item.id);
    await deleteGalleryItem({ itemId: item.id }).catch(() => ({ ok: false }));
    setRowBusy(null);
    router.refresh();
  };

  const saveOrder = async (next: string[]) => {
    if (next.length === orderIds.length && next.every((id, index) => id === orderIds[index])) return;
    setPending({ from: serverKey, ids: next });
    setOrderError(false);
    setSaving((count) => count + 1);
    const result = await reorderGalleryItems({
      eventId: scope.eventId ?? null,
      campaignId: scope.campaignId ?? null,
      ids: next,
    }).catch(() => ({ ok: false }));
    setSaving((count) => count - 1);
    if (!result.ok) {
      setPending(null);
      setOrderError(true);
    }
    router.refresh();
  };

  const onDragEnd = (event: DragEndEvent) => {
    const active = String(event.active.id);
    setActiveId(null);
    if (!event.over) return;
    const moving = selected.includes(active) ? selected : [active];
    void saveOrder(moveGroup(orderIds, moving, active, String(event.over.id)));
  };

  const select = (id: string, range: boolean) => {
    if (range && anchor && anchor !== id && byId.has(anchor)) {
      const run = rangeBetween(orderIds, anchor, id);
      setPicked([...new Set([...selected, ...run])]);
    } else {
      setPicked(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);
    }
    setAnchor(id);
  };

  const place = (id: string | number) => orderIds.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => t("galleryDragPicked", { position: place(active.id), total: orderIds.length }),
    onDragOver: ({ over }) => (over ? t("galleryDragOver", { position: place(over.id), total: orderIds.length }) : undefined),
    onDragEnd: ({ over }) =>
      over ? t("galleryDragDropped", { position: place(over.id), total: orderIds.length }) : t("galleryDragCancelled"),
    onDragCancel: () => t("galleryDragCancelled"),
  };

  const form = (
    <form onSubmit={submit} className={`grid gap-3 ${inline ? "rounded-lg bg-paper p-4" : ""}`}>
      <label className="block">
        <span className="text-[14px] font-semibold">{t("galleryFiles")}</span>
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={onFiles}
          disabled={uploading}
          className="mt-1 block text-[14.5px] file:mr-3 file:rounded-lg file:border-0 file:bg-sea file:px-4 file:py-2 file:font-semibold file:text-paper"
        />
      </label>
      {paths.length > 0 ? (
        <p className="font-mono text-[13px] text-sea">
          {t("galleryUploaded", { count: paths.length })}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[14px] font-semibold">
          {t("galleryCaption")}
          <input name="caption" maxLength={300} className={inputClass} />
        </label>
        <label className="text-[14px] font-semibold">
          {t("galleryCredit")}
          <input name="credit" maxLength={120} className={inputClass} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[14.5px] font-semibold">
        <input type="checkbox" name="publish" defaultChecked className="h-4 w-4 accent-sea" />
        {t("galleryPublishNow")}
      </label>
      <div>
        <button
          type="submit"
          disabled={state === "busy" || uploading || paths.length === 0}
          className="rounded-lg bg-ink px-5 py-2.5 text-[14.5px] font-bold text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {t("gallerySave")}
        </button>
      </div>
      {state === "error" ? (
        <p role="alert" className="text-[14px] font-semibold text-red-dark">
          {t("actionError")}
        </p>
      ) : null}
    </form>
  );

  return (
    <div className={inline ? "" : "mt-4"}>
      {dialog.element}
      {inline ? (
        form
      ) : (
        <>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-lg bg-red px-4 py-2.5 text-[14.5px] font-bold text-paper transition-colors hover:bg-red-dark"
          >
            + {t("galleryAdd")}
          </button>
          <SidePanel open={open} title={t("galleryAdd")} onClose={() => setOpen(false)}>
            {form}
          </SidePanel>
        </>
      )}

      {items.length > 0 ? (
        <div className="mt-4">
          {sortable ? (
            // In a panel the bar sticks to the panel's very top: a sticky box stops at the scroller's padding, so it is offset by that padding or photos show through the gap.
            <div className={`sticky z-10 -mx-1 flex min-h-11 flex-wrap items-center gap-2 bg-mist px-1 py-2 text-[14px] ${inline ? "-top-5" : "top-0"}`}>
              {selected.length > 0 ? (
                <>
                  <span className="font-mono font-bold">{t("gallerySelectedCount", { count: selected.length })}</span>
                  <button type="button" onClick={() => void saveOrder(moveToEdge(orderIds, selected, "start"))} className={selectionButton}>
                    {t("galleryMoveStart")}
                  </button>
                  <button type="button" onClick={() => void saveOrder(moveToEdge(orderIds, selected, "end"))} className={selectionButton}>
                    {t("galleryMoveEnd")}
                  </button>
                  <button type="button" onClick={() => setPicked([])} className={selectionButton}>
                    {t("galleryClearSelection")}
                  </button>
                </>
              ) : (
                <p className="text-black/60">{t("galleryOrderHint")}</p>
              )}
              <span role="status" className="text-black/60">
                {saving > 0 ? t("galleryOrderSaving") : ""}
              </span>
            </div>
          ) : null}
          {orderError ? (
            <p role="alert" className="mb-2 text-[14px] font-semibold text-red-dark">
              {t("actionError")}
            </p>
          ) : null}
          <DndContext
            id={dndId}
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{ announcements, screenReaderInstructions: { draggable: t("galleryDragInstructions") } }}
            onDragStart={(event) => setActiveId(String(event.active.id))}
            onDragCancel={() => setActiveId(null)}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={orderIds} strategy={rectSortingStrategy}>
              <ul className={`grid grid-cols-2 gap-3 ${inline ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
                {ordered.map((item, index) => (
                  <GalleryTile
                    key={item.id}
                    item={item}
                    position={index + 1}
                    total={ordered.length}
                    sortable={sortable}
                    selected={selected.includes(item.id)}
                    travelling={dragCount > 1 && item.id !== activeId && selected.includes(item.id)}
                    busy={rowBusy === item.id}
                    reducedMotion={reducedMotion}
                    onSelect={select}
                    onToggle={toggle}
                    onRemove={remove}
                  />
                ))}
              </ul>
            </SortableContext>
            <DragOverlay dropAnimation={reducedMotion ? null : undefined}>
              {activeItem ? (
                <div className="relative cursor-grabbing overflow-hidden rounded-lg ring-2 ring-sea">
                  {galleryImageUrl(activeItem.storage_path) ? (
                    <Image
                      src={galleryImageUrl(activeItem.storage_path) as string}
                      alt=""
                      width={400}
                      height={300}
                      draggable={false}
                      className="aspect-[4/3] w-full bg-mist object-cover"
                    />
                  ) : (
                    <div className="aspect-[4/3] w-full bg-mist-2" />
                  )}
                  {dragCount > 1 ? (
                    <span className="absolute right-2 top-2 flex h-8 min-w-8 items-center justify-center rounded-lg bg-sea px-2 font-mono text-[15px] font-bold text-paper">
                      {dragCount}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
      ) : inline ? (
        <p className="mt-3 text-[14px] text-black/60">{t("galleryEmptyScoped")}</p>
      ) : null}
    </div>
  );
}
