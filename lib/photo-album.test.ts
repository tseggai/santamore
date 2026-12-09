import { describe, expect, it } from "vitest";

import { albumDue, albumPath, albumRecipients, cleanAlbumCode, cleanPhotoId, type AlbumBooking } from "@/lib/photo-album";

const CODE = "0123456789abcdef0123456789abcdef";
const PHOTO = "11111111-2222-4333-8444-555555555555";

describe("album addresses", () => {
  it("accept a code and a photograph id, and nothing else", () => {
    expect(cleanAlbumCode(` ${CODE.toUpperCase()} `)).toBe(CODE);
    expect(cleanAlbumCode("ABCDEFGHJK")).toBeNull();
    expect(cleanPhotoId(PHOTO)).toBe(PHOTO);
    expect(cleanPhotoId("../etc")).toBeNull();
  });

  it("point at the album and at one photograph in it", () => {
    expect(albumPath(CODE)).toBe(`/album/${CODE}`);
    expect(albumPath(CODE, PHOTO)).toBe(`/album/${CODE}/${PHOTO}`);
  });
});

describe("albumDue", () => {
  const event = { starts_at: "2026-12-11T18:00:00Z", ends_at: "2026-12-11T22:30:00Z" };

  it("waits for the event to end", () => {
    expect(albumDue(event, Date.parse("2026-12-11T21:00:00Z"))).toBe(false);
  });

  it("is due the morning after", () => {
    expect(albumDue(event, Date.parse("2026-12-12T08:00:00Z"))).toBe(true);
  });

  it("leaves an event from last week to be sent by hand", () => {
    expect(albumDue(event, Date.parse("2026-12-18T08:00:00Z"))).toBe(false);
  });
});

describe("albumRecipients", () => {
  const row = (id: string, over: Partial<AlbumBooking> = {}): AlbumBooking => ({ id, partyOf: null, email: `${id}@example.com`, name: id, locale: null, status: "confirmed", checkedInAt: null, albumSentAt: null, ...over });

  it("writes to everyone who registered when the door was not used", () => {
    expect(albumRecipients([row("ana"), row("marko"), row("guest", { partyOf: "ana" })]).map((r) => r.email)).toEqual(["ana@example.com", "marko@example.com"]);
  });

  it("writes only to bookings with someone in, once the door was used", () => {
    const rows = [row("ana"), row("guest", { partyOf: "ana", checkedInAt: "2026-12-11T18:05:00Z" }), row("marko"), row("iva", { checkedInAt: "2026-12-11T18:10:00Z" })];
    expect(albumRecipients(rows).map((r) => r.email)).toEqual(["ana@example.com", "iva@example.com"]);
  });

  it("leaves out the cancelled, the already sent and those without an address", () => {
    expect(albumRecipients([row("a", { status: "cancelled" }), row("b", { albumSentAt: "2026-12-12T08:00:00Z" }), row("c", { email: null }), row("d")]).map((r) => r.email)).toEqual(["d@example.com"]);
  });

  it("sends one letter to an address that holds two bookings", () => {
    const letters = albumRecipients([row("a", { email: "Same@example.com" }), row("b", { email: "same@example.com" })]);
    expect(letters).toHaveLength(1);
    expect(letters[0].ids).toEqual(["a", "b"]);
  });
});
