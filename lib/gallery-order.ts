/**
 * Order of the photos of one event or cause. Photos carry one global
 * `sort_order`; reordering inside a scope hands the scope's own values out
 * again in the new order, so the photos of every other event stay where
 * they are.
 */

/**
 * Drop a group of photos where one of them was dragged to: `activeId` is
 * the photo under the pointer, `overId` the photo it was dropped on. The
 * group keeps its own order and lands where a single photo would have.
 */
export function moveGroup(order: string[], moving: string[], activeId: string, overId: string): string[] {
  const group = new Set(moving);
  group.add(activeId);
  const from = order.indexOf(activeId);
  const to = order.indexOf(overId);
  if (from === -1 || to === -1 || from === to) return order;
  const rest = order.filter((id) => !group.has(id));
  const picked = order.filter((id) => group.has(id));
  let index = order.slice(0, to).filter((id) => !group.has(id)).length;
  // Dragged down the list, a photo lands after the one it was dropped on.
  if (from < to && !group.has(overId)) index += 1;
  return [...rest.slice(0, index), ...picked, ...rest.slice(index)];
}

/** Send a group of photos to the front or the back, in their own order. */
export function moveToEdge(order: string[], moving: string[], edge: "start" | "end"): string[] {
  const group = new Set(moving);
  const rest = order.filter((id) => !group.has(id));
  const picked = order.filter((id) => group.has(id));
  return edge === "start" ? [...picked, ...rest] : [...rest, ...picked];
}

/** Every photo from `from` to `to` inclusive, whichever comes first. */
export function rangeBetween(order: string[], from: string, to: string): string[] {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a === -1 || b === -1) return b === -1 ? [] : [to];
  return order.slice(Math.min(a, b), Math.max(a, b) + 1);
}

export interface SortRow {
  id: string;
  sort_order: number;
}

/**
 * The writes that put `ids` in this order: the values those photos already
 * hold, handed out again from the lowest up. Where two of them share a
 * value there are not enough places to hand out, so the photos take a fresh
 * run starting at `freshBase` (one past the highest value in the gallery).
 * Only rows whose value changes are returned.
 */
export function reassignSortOrders(rows: SortRow[], ids: string[], freshBase: number): SortRow[] {
  const current = new Map(rows.map((row) => [row.id, row.sort_order]));
  const known = ids.filter((id) => current.has(id));
  const values = known.map((id) => current.get(id) as number).sort((a, b) => a - b);
  const distinct = values.every((value, index) => index === 0 || value > values[index - 1]);
  const slots = distinct ? values : values.map((_, index) => freshBase + index);
  return known
    .map((id, index) => ({ id, sort_order: slots[index] }))
    .filter((row) => row.sort_order !== current.get(row.id));
}
