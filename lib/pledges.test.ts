import { describe, expect, it } from "vitest";

import { countPledges, shownFigures, withPledges, type PledgeRowBySlug } from "@/lib/pledges";

const pledges: PledgeRowBySlug[] = [
  { slug: "santamore-26", pledged_cents: 167000, total_cents: 167000, donor_count: 17 },
  { slug: "b", pledged_cents: 5000, total_cents: 9000, donor_count: 3 },
  { slug: "none", pledged_cents: 0, total_cents: 0, donor_count: 0 },
];

describe("pledges on rows", () => {
  const rows = [
    { slug: "a", raised_cents: 8000, donor_count: 2 },
    { slug: "santamore-26", raised_cents: 0, donor_count: 0 },
    { slug: "b", raised_cents: 4000, donor_count: 1 },
    { slug: "none", raised_cents: 100, donor_count: 1 },
  ];

  it("shows received plus pledged on each row in pledge mode, in the order given", () => {
    expect(withPledges(rows, pledges, true)).toEqual([
      { slug: "a", raised_cents: 8000, donor_count: 2 },
      { slug: "santamore-26", raised_cents: 167000, donor_count: 17 },
      { slug: "b", raised_cents: 9000, donor_count: 3 },
      { slug: "none", raised_cents: 100, donor_count: 1 },
    ]);
  });

  it("leaves rows alone outside pledge mode or without pledges", () => {
    expect(withPledges(rows, pledges, false)).toBe(rows);
    expect(withPledges(rows, null, true)).toBe(rows);
    expect(withPledges(rows, [], true)).toBe(rows);
  });

  it("ranks a board again by the new figures", () => {
    expect(countPledges(rows, pledges, true).map((row) => row.slug)).toEqual(["santamore-26", "b", "a", "none"]);
    expect(countPledges(rows, pledges, false)).toBe(rows);
  });

  it("leaves a row without a donor count without one", () => {
    expect(withPledges([{ slug: "b", raised_cents: 1 }], pledges, true)).toEqual([{ slug: "b", raised_cents: 9000 }]);
  });
});

describe("a page's own figures", () => {
  const totals = { raisedCents: 4000, donorCount: 1 };
  it("counts a pledger as a donor in pledge mode", () => {
    expect(shownFigures(totals, pledges[1], true)).toEqual({ raisedCents: 9000, donorCount: 3, pledgedCents: 5000, pledgesIncluded: true });
  });
  it("keeps money received as the headline once the account is open", () => {
    expect(shownFigures(totals, pledges[1], false)).toEqual({ raisedCents: 4000, donorCount: 1, pledgedCents: 5000, pledgesIncluded: false });
  });
  it("shows nothing extra without pledges", () => {
    expect(shownFigures(totals, null, true)).toEqual({ raisedCents: 4000, donorCount: 1, pledgedCents: 0, pledgesIncluded: false });
  });
});
