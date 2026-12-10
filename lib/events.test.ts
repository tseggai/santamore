import { describe, expect, it } from "vitest";

import { MAX_CONTRIBUTION_CENTS, activeTiers, distanceNames, eventEnded, isContribution, parseDistances, parseTiers, placesByTier, placesRunningLow, tierSeatsLeft, tiersAllExpired, tierWithoutRoom, tiersFor, wholeTableFree } from "@/lib/events";

describe("price tiers", () => {
  it("keeps a valid until date and drops a malformed one", () => {
    const tiers = parseTiers([
      { label: "Early bird", amount_cents: 1500, until: "2026-10-01" },
      { label: "Regular", amount_cents: 2000, until: "soon" },
      { label: "Child", amount_cents: 0 },
    ]);
    expect(tiers.map((t) => t.until)).toEqual(["2026-10-01", null, null]);
  });

  it("offers a dated tier through its whole last day and not after", () => {
    const tiers = parseTiers([
      { label: "Early bird", amount_cents: 1500, until: "2026-10-01" },
      { label: "Regular", amount_cents: 2000 },
    ]);
    expect(activeTiers(tiers, new Date("2026-10-01T23:00:00Z")).map((t) => t.label)).toEqual(["Early bird", "Regular"]);
    expect(activeTiers(tiers, new Date("2026-10-02T00:30:00Z")).map((t) => t.label)).toEqual(["Regular"]);
  });
});

describe("distances", () => {
  it("reads plain names and named distances with places", () => {
    expect(parseDistances(["5 km", " ", { name: "Half 1.9 / 90 / 21", capacity: 350 }, { name: "Olympic", capacity: -1 }, { capacity: 3 }])).toEqual([
      { name: "5 km", capacity: null },
      { name: "Half 1.9 / 90 / 21", capacity: 350 },
      { name: "Olympic", capacity: null },
    ]);
    expect(distanceNames([{ name: "10 km", capacity: 100 }, "5 km"])).toEqual(["10 km", "5 km"]);
  });

  it("offers a distance its own tiers and the general ones", () => {
    const tiers = parseTiers([
      { label: "Half early", amount_cents: 18990, distance: "Half" },
      { label: "Olympic early", amount_cents: 13990, distance: "Olympic" },
      { label: "Child", amount_cents: 0 },
    ]);
    expect(tiersFor(tiers, "Half").map((t) => t.label)).toEqual(["Half early", "Child"]);
    expect(tiersFor(tiers, null).map((t) => t.label)).toEqual(["Child"]);
  });
});

describe("isContribution", () => {
  it("takes zero, the suggestion, and anything up to the ceiling", () => {
    expect(isContribution(0)).toBe(true);
    expect(isContribution(2500)).toBe(true);
    expect(isContribution(MAX_CONTRIBUTION_CENTS)).toBe(true);
  });
  it("refuses negatives, fractions of a cent, and typos above the ceiling", () => {
    expect(isContribution(-1)).toBe(false);
    expect(isContribution(25.5)).toBe(false);
    expect(isContribution(MAX_CONTRIBUTION_CENTS + 1)).toBe(false);
    expect(isContribution("25")).toBe(false);
  });
});

describe("tier seats and tables", () => {
  const tiers = parseTiers([
    { label: "Benefactor", amount_cents: 35000, seats: 12, table_seats: 6 },
    { label: "Patron", amount_cents: 25000, seats: 8, table_seats: 4 },
    { label: "Guest", amount_cents: 15000, seats: 20 },
    { label: "Open", amount_cents: 0 },
  ]);
  const [benefactor, patron, guest, open] = tiers;

  it("reads seats and table size, and drops values that are not whole and positive", () => {
    expect(benefactor).toMatchObject({ seats: 12, table_seats: 6 });
    expect(guest).toMatchObject({ seats: 20, table_seats: null });
    expect(parseTiers([{ label: "x", amount_cents: 1, seats: 0, table_seats: 1 }])[0]).toMatchObject({ seats: null, table_seats: null });
    expect(parseTiers([{ label: "x", amount_cents: 1, seats: 2.5, table_seats: "6" }])[0]).toMatchObject({ seats: null, table_seats: null });
  });

  it("counts what is left, never below zero, and null without a limit", () => {
    expect(tierSeatsLeft(benefactor, {})).toBe(12);
    expect(tierSeatsLeft(benefactor, { Benefactor: 5 })).toBe(7);
    expect(tierSeatsLeft(benefactor, { Benefactor: 14 })).toBe(0);
    expect(tierSeatsLeft(open, { Open: 300 })).toBeNull();
  });

  it("offers a whole table while a table's worth of places is left", () => {
    expect(wholeTableFree(benefactor, {})).toBe(true);
    expect(wholeTableFree(benefactor, { Benefactor: 6 })).toBe(true);
    expect(wholeTableFree(benefactor, { Benefactor: 7 })).toBe(false);
    expect(wholeTableFree(patron, { Patron: 4 })).toBe(true);
    expect(wholeTableFree(patron, { Patron: 5 })).toBe(false);
    expect(wholeTableFree(guest, {})).toBe(false);
  });

  it("finds the tier a party does not fit in", () => {
    const party = placesByTier(["Benefactor", "Benefactor", "Guest", null, undefined]);
    expect(party).toEqual({ Benefactor: 2, Guest: 1 });
    expect(tierWithoutRoom(tiers, party, {})).toBeNull();
    expect(tierWithoutRoom(tiers, party, { Benefactor: 11 })).toBe("Benefactor");
    expect(tierWithoutRoom(tiers, party, { Guest: 20 })).toBe("Guest");
    expect(tierWithoutRoom(tiers, placesByTier(["Open", "Open"]), { Open: 999 })).toBeNull();
  });
});

describe("eventEnded", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  it("is over once its end has passed", () => {
    expect(eventEnded({ starts_at: "2026-11-17T22:00:00Z", ends_at: "2026-12-31T22:00:00Z" }, now)).toBe(false);
    expect(eventEnded({ starts_at: "2026-12-06T14:00:00Z", ends_at: "2026-12-06T18:00:00Z" }, now)).toBe(true);
  });
  it("without an end, stays current for half a day after it starts", () => {
    expect(eventEnded({ starts_at: "2026-12-08T10:00:00Z" }, now)).toBe(false);
    expect(eventEnded({ starts_at: "2026-12-07T23:00:00Z", ends_at: null }, now)).toBe(true);
    expect(eventEnded({ starts_at: "2026-12-10T10:00:00Z" }, now)).toBe(false);
    expect(eventEnded({ starts_at: null }, now)).toBe(false);
  });
});

describe("placesRunningLow", () => {
  it("stays quiet while there is room, and with no limit", () => {
    expect(placesRunningLow(30, 40)).toBe(false);
    expect(placesRunningLow(9, 40)).toBe(false);
    expect(placesRunningLow(null, 40)).toBe(false);
    expect(placesRunningLow(2, null)).toBe(false);
  });

  it("speaks up for the last fifth, or the last three", () => {
    expect(placesRunningLow(8, 40)).toBe(true);
    expect(placesRunningLow(3, 8)).toBe(true);
    expect(placesRunningLow(4, 8)).toBe(false);
  });

  it("leaves a full event to say it is full", () => {
    expect(placesRunningLow(0, 40)).toBe(false);
  });
});

describe("tiersAllExpired", () => {
  const tier = (until: string | null) => ({ label: "Guest", amount_cents: 15000, until });

  it("is false while a tier is on offer, its last day included", () => {
    expect(tiersAllExpired([tier("2026-12-10")], new Date("2026-12-10T22:00:00Z"))).toBe(false);
    expect(tiersAllExpired([tier("2026-12-09"), tier(null)], new Date("2026-12-11T10:00:00Z"))).toBe(false);
  });

  it("is true once every tier is past its last day", () => {
    expect(tiersAllExpired([tier("2026-12-10"), tier("2026-12-10")], new Date("2026-12-11T00:30:00Z"))).toBe(true);
  });

  it("is false for an event with no tiers at all", () => {
    expect(tiersAllExpired([], new Date("2026-12-11T00:30:00Z"))).toBe(false);
  });
});
