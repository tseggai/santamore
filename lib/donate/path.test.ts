import { describe, expect, it } from "vitest";

import { donateFromPath } from "@/lib/donate/path";

describe("the header's Donate button", () => {
  it("gives to the fundraiser whose page it is on", () => {
    expect(donateFromPath("/f/oleksandr")).toEqual({ request: { kind: "fundraiser", slug: "oleksandr" }, href: "/f/oleksandr/podrzi" });
    expect(donateFromPath("/f/jana-markovic/podrzi").request).toEqual({ kind: "fundraiser", slug: "jana-markovic" });
  });

  it("gives to the open cause everywhere else", () => {
    for (const path of ["/", "/kampanje/santamore-26", "/prikupljaci", "/t/team-a", "/f", "/f/", "/fundraisers/x", "/f/Bad_Slug"]) {
      expect(donateFromPath(path)).toEqual({ request: { kind: "campaign" }, href: "/podrzi" });
    }
  });
});
