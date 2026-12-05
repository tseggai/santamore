import { describe, expect, it } from "vitest";

import { PHOTO_CODE, balanceTwoLines, boothSettings, cleanPhotoCode, coverCrop, defaultSlogan, generatePhotoCode, wrapLines } from "@/lib/photo-booth";

describe("photo booth", () => {
  it("draws codes that match the stored pattern and do not repeat", () => {
    const codes = new Set(Array.from({ length: 200 }, () => generatePhotoCode()));
    expect(codes.size).toBe(200);
    for (const code of codes) expect(code).toMatch(PHOTO_CODE);
  });

  it("cleans a code from a URL and refuses what cannot be one", () => {
    expect(cleanPhotoCode("abcd-efgh-jk")).toBe("ABCDEFGHJK");
    expect(cleanPhotoCode("ABCDEFGHJ")).toBeNull();
    expect(cleanPhotoCode("ABCDEFGH10")).toBeNull();
    expect(cleanPhotoCode("../../etc/passwd")).toBeNull();
  });

  it("starts a race on the running slogan and a gathering on the attending one", () => {
    expect(defaultSlogan("race")).toBe("run");
    expect(defaultSlogan("challenge")).toBe("run");
    expect(defaultSlogan("social")).toBe("here");
  });

  it("reads stored settings, falling back when they are missing or broken", () => {
    expect(boothSettings(null, "race")).toEqual({ sloganKey: "run", sloganText: null });
    expect(boothSettings({ slogan_key: "give" }, "race")).toEqual({ sloganKey: "give", sloganText: null });
    expect(boothSettings({ slogan_key: "custom", slogan_text: "  I painted for Santamore " }, "social")).toEqual({ sloganKey: "custom", sloganText: "I painted for Santamore" });
    expect(boothSettings({ slogan_key: "custom", slogan_text: "  " }, "social")).toEqual({ sloganKey: "here", sloganText: null });
    expect(boothSettings({ slogan_key: "nonsense" }, "social")).toEqual({ sloganKey: "here", sloganText: null });
  });

  it("wraps words to a width and says when the lines do not fit", () => {
    const measure = (line: string) => line.length * 10;
    expect(wrapLines("I run for Santamore", 120, 2, measure)).toEqual({ lines: ["I run for", "Santamore"], fits: true });
    expect(wrapLines("I run for Santamore", 60, 2, measure).fits).toBe(false);
    expect(wrapLines("Santamoreeeeeeeeee", 100, 2, measure)).toEqual({ lines: ["Santamoreeeeeeeeee"], fits: false });
  });

  it("sets a slogan on two lines of about the same width", () => {
    const measure = (line: string) => line.length;
    expect(balanceTwoLines("I run for Santamore", measure)).toEqual(["I run for", "Santamore"]);
    expect(balanceTwoLines("Slikam, pijuckam i igram se za Santamore", measure)).toEqual(["Slikam, pijuckam i", "igram se za Santamore"]);
    expect(balanceTwoLines("Santamore", measure)).toEqual(["Santamore"]);
    expect(balanceTwoLines("  ", measure)).toEqual([]);
  });

  it("cuts a photograph to cover a box from its centre", () => {
    expect(coverCrop(2000, 1000, 1000, 1000)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
    expect(coverCrop(1000, 2000, 1000, 1000)).toEqual({ sx: 0, sy: 500, sw: 1000, sh: 1000 });
  });
});
