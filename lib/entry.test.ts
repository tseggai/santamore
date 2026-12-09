import { describe, expect, it } from "vitest";

import { arrivedCount, cleanEntryCode, entryPath, entryState, usedAt } from "@/lib/entry";

const CODE = "0123456789abcdef0123456789abcdef";

describe("cleanEntryCode", () => {
  it("accepts a code, whatever its case or padding", () => {
    expect(cleanEntryCode(CODE)).toBe(CODE);
    expect(cleanEntryCode(`  ${CODE.toUpperCase()} `)).toBe(CODE);
  });

  it("refuses anything else", () => {
    expect(cleanEntryCode("")).toBeNull();
    expect(cleanEntryCode(null)).toBeNull();
    expect(cleanEntryCode(CODE.slice(1))).toBeNull();
    expect(cleanEntryCode(`${CODE}/../admin`)).toBeNull();
    expect(cleanEntryCode(CODE.replace("a", "g"))).toBeNull();
  });
});

describe("entryPath", () => {
  it("is the page the code opens", () => {
    expect(entryPath(CODE)).toBe(`/ulaz/${CODE}`);
  });
});

describe("a booking at the door", () => {
  const out = { checkedInAt: null };
  const at = (time: string) => ({ checkedInAt: time });

  it("counts who is in", () => {
    expect(arrivedCount([out, out])).toBe(0);
    expect(arrivedCount([at("2026-12-11T18:05:00Z"), out, at("2026-12-11T18:20:00Z")])).toBe(2);
  });

  it("is used only once everyone is in", () => {
    expect(entryState([out, out])).toBe("none");
    expect(entryState([at("2026-12-11T18:05:00Z"), out])).toBe("some");
    expect(entryState([at("2026-12-11T18:05:00Z"), at("2026-12-11T18:20:00Z")])).toBe("all");
  });

  it("was used when the last person came in", () => {
    expect(usedAt([at("2026-12-11T18:05:00Z"), out])).toBeNull();
    expect(usedAt([at("2026-12-11T18:20:00Z"), at("2026-12-11T18:05:00Z")])).toBe("2026-12-11T18:20:00Z");
    expect(usedAt([])).toBeNull();
  });
});
