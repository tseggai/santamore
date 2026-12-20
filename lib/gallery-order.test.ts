import { describe, expect, it } from "vitest";

import { moveGroup, moveToEdge, rangeBetween, reassignSortOrders } from "@/lib/gallery-order";

const order = ["a", "b", "c", "d", "e", "f"];

describe("gallery order", () => {
  it("moves one photo to where it was dropped, in either direction", () => {
    expect(moveGroup(order, [], "b", "e")).toEqual(["a", "c", "d", "e", "b", "f"]);
    expect(moveGroup(order, [], "e", "b")).toEqual(["a", "e", "b", "c", "d", "f"]);
    expect(moveGroup(order, [], "a", "f")).toEqual(["b", "c", "d", "e", "f", "a"]);
    expect(moveGroup(order, [], "f", "a")).toEqual(["f", "a", "b", "c", "d", "e"]);
  });

  it("moves a selection together and keeps its own order", () => {
    expect(moveGroup(order, ["a", "c"], "a", "e")).toEqual(["b", "d", "e", "a", "c", "f"]);
    expect(moveGroup(order, ["d", "f"], "f", "b")).toEqual(["a", "d", "f", "b", "c", "e"]);
    // dragged by its last photo, the selection still lands as one run
    expect(moveGroup(order, ["a", "c"], "c", "f")).toEqual(["b", "d", "e", "f", "a", "c"]);
  });

  it("gathers a scattered selection when it is dropped on one of its own", () => {
    expect(moveGroup(order, ["a", "c", "e"], "a", "c")).toEqual(["b", "a", "c", "e", "d", "f"]);
  });

  it("leaves the order alone when nothing moved or an id is unknown", () => {
    expect(moveGroup(order, [], "b", "b")).toBe(order);
    expect(moveGroup(order, [], "b", "zz")).toBe(order);
    expect(moveGroup(order, [], "zz", "b")).toBe(order);
  });

  it("sends a selection to the front or the back", () => {
    expect(moveToEdge(order, ["e", "b"], "start")).toEqual(["b", "e", "a", "c", "d", "f"]);
    expect(moveToEdge(order, ["e", "b"], "end")).toEqual(["a", "c", "d", "f", "b", "e"]);
  });

  it("selects a run between two photos, whichever was clicked first", () => {
    expect(rangeBetween(order, "b", "d")).toEqual(["b", "c", "d"]);
    expect(rangeBetween(order, "d", "b")).toEqual(["b", "c", "d"]);
    expect(rangeBetween(order, "gone", "d")).toEqual(["d"]);
  });

  it("hands the photos' own places out again and writes only what changed", () => {
    const rows = [
      { id: "a", sort_order: 10 },
      { id: "b", sort_order: 14 },
      { id: "c", sort_order: 15 },
      { id: "d", sort_order: 40 },
    ];
    expect(reassignSortOrders(rows, ["a", "d", "b", "c"], 100)).toEqual([
      { id: "d", sort_order: 14 },
      { id: "b", sort_order: 15 },
      { id: "c", sort_order: 40 },
    ]);
    expect(reassignSortOrders(rows, ["a", "b", "c", "d"], 100)).toEqual([]);
  });

  it("takes a fresh run when two photos share a place", () => {
    const rows = [
      { id: "a", sort_order: 0 },
      { id: "b", sort_order: 0 },
      { id: "c", sort_order: 3 },
    ];
    expect(reassignSortOrders(rows, ["c", "a", "b"], 50)).toEqual([
      { id: "c", sort_order: 50 },
      { id: "a", sort_order: 51 },
      { id: "b", sort_order: 52 },
    ]);
  });

  it("skips ids it has no row for", () => {
    const rows = [
      { id: "a", sort_order: 1 },
      { id: "b", sort_order: 2 },
    ];
    expect(reassignSortOrders(rows, ["b", "gone", "a"], 9)).toEqual([
      { id: "b", sort_order: 1 },
      { id: "a", sort_order: 2 },
    ]);
  });
});
