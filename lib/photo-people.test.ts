import { describe, expect, it } from "vitest";

import { findGuest, guestOptions, ownPhotoIds } from "@/lib/photo-people";

describe("guestOptions", () => {
  it("lists named people in order and leaves out seats without a name", () => {
    expect(guestOptions([{ id: "b", name: "Marko", hostName: null }, { id: "c", name: null, hostName: "Ana" }, { id: "a", name: "Ana", hostName: null }])).toEqual([
      { id: "a", label: "Ana" },
      { id: "b", label: "Marko" },
    ]);
  });

  it("tells namesakes apart by who they came with", () => {
    const options = guestOptions([{ id: "a", name: "Ivan Marić", hostName: "Ana" }, { id: "b", name: "Ivan Marić", hostName: "Marko" }]);
    expect(options.map((option) => option.label)).toEqual(["Ivan Marić (Ana)", "Ivan Marić (Marko)"]);
  });
});

describe("findGuest", () => {
  const guests = [{ id: "r1", label: "Ana Petrović" }, { id: "r2", label: "Marko Petrović" }, { id: "r3", label: "Iva Marić" }];

  it("finds a whole name, whatever the case", () => {
    expect(findGuest("ana petrović", guests)?.id).toBe("r1");
  });

  it("takes a part of a name when only one person fits", () => {
    expect(findGuest("iva", guests)?.id).toBe("r3");
    expect(findGuest("Marko", guests)?.id).toBe("r2");
  });

  it("refuses to guess between two people, or at nobody", () => {
    expect(findGuest("Petrović", guests)).toBeNull();
    expect(findGuest("Jelena", guests)).toBeNull();
    expect(findGuest("  ", guests)).toBeNull();
  });
});

describe("ownPhotoIds", () => {
  // Ana's booking b1 brings a guest g1; Marko's booking is b2.
  const bookingOf = new Map([["b1", "b1"], ["g1", "b1"], ["b2", "b2"]]);
  const tags = [
    { photoId: "p1", registrationId: "b1" },
    { photoId: "p2", registrationId: "g1" },
    { photoId: "p2", registrationId: "b1" },
    { photoId: "p3", registrationId: "b2" },
  ];

  it("gathers the photographs naming the person or their guests, each once", () => {
    expect(ownPhotoIds(["b1"], tags, bookingOf)).toEqual(["p1", "p2"]);
    expect(ownPhotoIds(["b2"], tags, bookingOf)).toEqual(["p3"]);
  });

  it("is empty for a booking nobody was named from", () => {
    expect(ownPhotoIds(["b9"], tags, bookingOf)).toEqual([]);
  });
});
