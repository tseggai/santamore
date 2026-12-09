import { getTranslations } from "next-intl/server";

import { DoorScanner, type DoorEvent } from "@/components/admin/DoorScanner";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

/**
 * The door, for the phone that checks people in: choose the event, open
 * the camera, and scan entry codes one after another. The same check-in is
 * in the registrations list, for a guest who has no code to show.
 */
export default async function AdminDoorPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { event: eventParam } = await searchParams;
  const t = await getTranslations("admin");
  const supabase = await createClient();

  const { data: eventRows } = await supabase.from("events").select("id, name, starts_at, ends_at").order("starts_at", { ascending: true });
  const events = (eventRows ?? []) as (DoorEvent & { ends_at: string | null })[];
  // Open on the event of the day: the first that has not ended more than a day ago, else the latest.
  const now = Date.now();
  const current = events.find((event) => new Date(event.ends_at ?? event.starts_at ?? 0).getTime() > now - DAY) ?? events[events.length - 1] ?? null;
  const selected = events.find((event) => event.id === eventParam) ?? current;

  // Every seat that is not cancelled is expected; before migration 0097 nobody can be counted in.
  const [{ count: expected }, { count: arrived }] = selected
    ? await Promise.all([
        supabase.from("registrations").select("id", { count: "exact", head: true }).eq("event_id", selected.id).neq("status", "cancelled"),
        supabase.from("registrations").select("id", { count: "exact", head: true }).eq("event_id", selected.id).neq("status", "cancelled").not("checked_in_at", "is", null),
      ])
    : [{ count: 0 }, { count: 0 }];

  return (
    <div>
      <h1 className="type-display text-3xl">{t("doorTitle")}</h1>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-black/65">{t("doorIntro")}</p>
      <div className="mt-6">
        {selected ? (
          <DoorScanner key={selected.id} events={events.map(({ id, name, starts_at }) => ({ id, name, starts_at }))} selectedId={selected.id} arrived={arrived ?? 0} expected={expected ?? 0} />
        ) : (
          <p className="rounded-lg bg-mist px-5 py-4 text-[15.5px]">{t("doorNoEvents")}</p>
        )}
      </div>
    </div>
  );
}
