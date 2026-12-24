import { describe, expect, it } from "vitest";

import packJson from "@/content/legal-pack/pack.json";
import { docTexts, formFieldIds, incompleteFields, initialFields, isIncomplete, isSoftEmptyLine, keepsPlaceholders, normalizeFieldState, resolveFields, sameEverywhere, sanitizeBlockText, splitTopLevel, packProblems, placeholderIds, sanitizeDraftHtml, savePackSchema, segments, bulletItems, type LegalPack, sectionOfDoc, guideOf, FOUNDATION_GUIDE, I18N_KEY, isOptionalEmpty } from "./legal-pack";

const pack = packJson as unknown as LegalPack;

describe("legal pack", () => {
  it("has the five filing forms, the statute with additions, and every draft", () => {
    expect(pack.forms.filter((f) => !f.section).map((f) => f.id)).toEqual(["01", "02", "03", "04a", "05"]);
    expect(pack.forms.find((f) => f.id === "04a")!.label).toBe("04");
    expect(pack.drafts.length).toBeGreaterThanOrEqual(14);
  });

  it("merges the additions into form 04a: every article once, the edits applied, the old numbers shifted", () => {
    const merged = pack.forms.find((f) => f.id === "04a")!;
    const heads = merged.blocks.flatMap((b) => (b.type === "h3" ? [b.me] : []));
    const expected: string[] = [];
    for (let n = 1; n <= 55; n++) { expected.push(`Član ${n}`); if (n === 17) for (const l of "abcdef") expected.push(`Član 17${l}`); }
    expect(heads).toEqual(expected);
    const texts = merged.blocks.flatMap((b) => (b.type === "p" ? [b.me] : b.type === "list" ? b.me : []));
    expect(texts).toContain("Organi udruženja su Skupština, Upravni odbor, Komisija za dodjelu sredstava i lice ovlašćeno za zastupanje (Izvršni direktor).");
    expect(texts).toContain("usvaja godišnji budžet udruženja;");
    expect(texts.some((t) => t.startsWith("Članovi koje predstavljaju opunomoćeni predstavnici u skladu sa članovima 17a do 17f"))).toBe(true);
    expect(texts.some((t) => /prestanku rada udruženja iz člana 52 ovog statuta/.test(t))).toBe(true);
    expect(texts.some((t) => /iz člana 39 ovog statuta/.test(t))).toBe(false);
    // The chapters sit where the additions say: proxies before Article 18, the three new ones before the staff chapter.
    const idx = (me: string) => merged.blocks.findIndex((b) => (b.type === "h2" || b.type === "h3") && b.me === me);
    expect(idx("Član 17f")).toBeLessThan(idx("Član 18"));
    expect(idx("UPRAVNI ODBOR")).toBeLessThan(idx("KOMISIJA ZA DODJELU SREDSTAVA"));
    expect(idx("OGRANCI")).toBeLessThan(idx("SLUŽBENICI (OSOBLJE)"));
    // The amendments adopted 2026-10-21: tie-breaks, the founder as first Director, default authority, two-thirds dismissal, the fee as a yearly decision.
    expect(texts.some((t) => t.startsWith("Ako je broj glasova jednak, o pitanju se ponovo glasa"))).toBe(true);
    expect(texts).toContain("Prvog Izvršnog direktora bira osnivačka skupština.");
    expect(texts.some((t) => t.startsWith("Izvršni direktor odlučuje o svakom pitanju"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Skupština odlučuje o razrješenju Izvršnog direktora prije isteka mandata samo"))).toBe(true);
    expect(texts).toContain("plaća članarinu, ako ju je Skupština utvrdila za tu kalendarsku godinu;");
    expect(texts.some((t) => /glas predsjednika Upravnog odbora/.test(t))).toBe(true);
    // The English side of a merged article is the summary on its first paragraph; the rest is Montenegrin only.
    const first = merged.blocks[idx("Član 32") + 1];
    expect(first.type === "p" && first.en.startsWith("Position and composition.")).toBe(true);
    expect(merged.blocks[idx("Član 32") + 2]).toMatchObject({ meOnly: true });
  });

  it("refers only to defined blanks, the same ones in both languages", () => {
    expect(packProblems(pack)).toEqual([]);
  });

  it("leaves no template blank in the statute", () => {
    const statute = pack.forms.find((f) => f.id === "04a")!;
    for (const block of statute.blocks) {
      if (block.type !== "p") continue;
      expect(block.me, block.en).not.toMatch(/___/);
      expect(block.en, block.me).not.toMatch(/___/);
      expect(block.me.trim()).not.toBe("");
      // The English side of an article the additions brought in is the draft's summary, carried on its heading, so its paragraphs may be empty.
      if (!block.added) expect(block.en.trim()).not.toBe("");
    }
  });

  it("never fabricates a fact: unknown values are bracketed", () => {
    const fields = initialFields(pack);
    for (const id of ["f1_jmb", "rep_jmb", "date", "addr"]) {
      expect(fields[id].me, id).toMatch(/^\[/);
    }
    expect(fields.org.me).toContain("Santamore");
  });

  it("splits a template into text, blanks and signature lines", () => {
    expect(segments("Osnivač {{f1_name}} {{sig}}")).toEqual([
      { type: "text", text: "Osnivač " },
      { type: "field", id: "f1_name" },
      { type: "text", text: " " },
      { type: "sig" },
    ]);
    expect(placeholderIds("{{org}} i {{org}} {{sig}}")).toEqual(["org"]);
  });
});

describe("sanitizeDraftHtml", () => {
  it("keeps the drafts' own markup", () => {
    const html = '<h2>1. Svrha / Purpose</h2><p class="en">Text with <b>bold</b>, <code>x</code> and <a href="https://santamore.me">a link</a>.</p><div class="tablewrap"><table><tr><th colspan="2">a</th></tr></table></div>';
    expect(sanitizeDraftHtml(html)).toBe('<h2>1. Svrha / Purpose</h2><p class="en">Text with <b>bold</b>, <code>x</code> and <a href="https://santamore.me" rel="noopener noreferrer">a link</a>.</p><div class="tablewrap"><table><tr><th colspan="2">a</th></tr></table></div>');
  });

  it("drops scripts, handlers, styles and unknown classes", () => {
    expect(sanitizeDraftHtml('<p onclick="x()" style="color:red" class="en evil">hi</p><script>alert(1)</script><span data-x="1">s</span>')).toBe('<p class="en">hi</p>alert(1)<span>s</span>');
    expect(sanitizeDraftHtml('<a href="javascript:alert(1)">x</a>')).toBe("<a>x</a>");
    expect(sanitizeDraftHtml("<p>a<br>b</p>")).toBe("<p>a<br />b</p>");
  });

  it("passes every shipped draft through unchanged in substance", () => {
    for (const draft of pack.drafts) {
      const clean = sanitizeDraftHtml(draft.html);
      expect(clean, draft.id).not.toBeNull();
      expect(clean!.replace(/<br \/>/g, "<br>").replace(/\s+/g, " ")).toBe(draft.html.replace(/\s+/g, " "));
    }
  });
});

describe("savePackSchema", () => {
  const schema = savePackSchema(pack);

  it("accepts each part of the pack and rejects unknown ids", () => {
    expect(schema.safeParse({ key: "fields", value: { org: { me: "a", en: "b", ru: "", tr: "", stale: ["ru", "tr"] } } }).success).toBe(true);
    expect(schema.safeParse({ key: "i18n:form:02:ru", value: { t: "Решение", "b3.0": "x" } }).success).toBe(true);
    expect(schema.safeParse({ key: "i18n:form:09:ru", value: { t: "x" } }).success).toBe(false);
    expect(schema.safeParse({ key: "fields", value: { nope: sameEverywhere("a") } }).success).toBe(false);
    expect(schema.safeParse({ key: "checks", value: { s1_1: true } }).success).toBe(true);
    expect(schema.safeParse({ key: "checks", value: { s9_999: true } }).success).toBe(false);
    expect(schema.safeParse({ key: "draft:impressum", value: { html: "<p>x</p>" } }).success).toBe(true);
    expect(schema.safeParse({ key: "draft:unknown", value: { html: "<p>x</p>" } }).success).toBe(false);
    expect(schema.safeParse({ key: "form:04a", value: { blocks: [{ type: "h3", me: "Član 1", en: "Article 1" }, { type: "p", me: "{{org}} je udruženje.", en: "{{org}} is an association.", meOnly: false }, { type: "list", me: ["a"], en: [] }] } }).success).toBe(true);
    expect(schema.safeParse({ key: "form:04a", value: { blocks: null } }).success).toBe(true);
    expect(schema.safeParse({ key: "form:09", value: { blocks: [] } }).success).toBe(false);
    expect(schema.safeParse({ key: "form:04", value: { blocks: [{ type: "p", me: "{{nope}}", en: "" }] } }).success).toBe(false);
    expect(schema.safeParse({ key: "form:01", value: { blocks: [{ type: "check", id: "s9_999", me: "x", en: "y" }] } }).success).toBe(false);
    expect(schema.safeParse({ key: "other", value: {} }).success).toBe(false);
  });

  it("accepts the whole initial field state", () => {
    expect(schema.safeParse({ key: "fields", value: initialFields(pack) }).success).toBe(true);
  });
});

describe("incomplete blanks", () => {
  it("treats empty and bracketed values as not completed", () => {
    expect(isIncomplete("")).toBe(true);
    expect(isIncomplete("  [Full name]")).toBe(true);
    expect(isIncomplete("Ana Anić")).toBe(false);
    expect(isIncomplete("4 (four)")).toBe(false);
  });

  it("lists what the Decision still needs, skipping empty optional founders", () => {
    const form = pack.forms.find((f) => f.id === "02")!;
    const fields = initialFields(pack);
    const before = incompleteFields(form, "en", fields, pack.fields);
    expect(before).toContain("f1_name");
    expect(before).toContain("date");
    expect(before).not.toContain("f2_name");
    expect(before).not.toContain("f4_name");
    expect(before).not.toContain("org");
    fields.f1_name = sameEverywhere("Ana Anić");
    expect(incompleteFields(form, "en", fields, pack.fields)).not.toContain("f1_name");
    // Naming founder 2 makes their JMB and address needed.
    fields.f2_name = sameEverywhere("Bo Bošković");
    const after = incompleteFields(form, "en", fields, pack.fields);
    expect(after).toContain("f2_jmb");
    expect(after).toContain("f2_addr");
    expect(after).not.toContain("f3_jmb");
  });

  it("takes a foreign founder's passport in place of a JMB, and asks for the issuing country with it", () => {
    const form = pack.forms.find((f) => f.id === "02")!;
    const fields = initialFields(pack);
    fields.f1_name = sameEverywhere("Ana Anić");
    // A citizen: the passport blanks may stay empty, the JMB is still needed.
    let missing = incompleteFields(form, "me", fields, pack.fields);
    expect(missing).toContain("f1_jmb");
    expect(missing).not.toContain("f1_pass");
    expect(missing).not.toContain("f1_state");
    // A passport number without its country: the country is needed, the JMB no longer is.
    fields.f1_pass = sameEverywhere("X0000001");
    missing = incompleteFields(form, "me", fields, pack.fields);
    expect(missing).not.toContain("f1_jmb");
    expect(missing).toContain("f1_state");
    fields.f1_state = sameEverywhere("Italija");
    missing = incompleteFields(form, "me", fields, pack.fields);
    expect(missing).not.toContain("f1_state");
    // The other way round: a country alone asks for the number.
    fields.f2_name = sameEverywhere("Bo Bošković");
    fields.f2_state = sameEverywhere("Italija");
    expect(incompleteFields(form, "me", fields, pack.fields)).toContain("f2_pass");
  });

  it("leaves a line off the page when its blanks may all stay empty", () => {
    const fields = initialFields(pack);
    fields.f1_name = sameEverywhere("Ana Anić");
    const passport = "broj pasoša {{f1_pass}}, država izdavaoca pasoša {{f1_state}}";
    // A citizen: no passport line, the JMB line stays to be filled.
    expect(isSoftEmptyLine(passport, fields, pack.fields, "me")).toBe(true);
    expect(isSoftEmptyLine("JMB {{f1_jmb}}", fields, pack.fields, "me")).toBe(false);
    // A foreign citizen: the passport line prints, the empty JMB line does not.
    fields.f1_pass = sameEverywhere("X0000001");
    expect(isSoftEmptyLine(passport, fields, pack.fields, "me")).toBe(false);
    expect(isSoftEmptyLine("JMB {{f1_jmb}}", fields, pack.fields, "me")).toBe(true);
    // A JMB that is filled in prints beside the passport.
    fields.f1_jmb = sameEverywhere("0101990000000");
    expect(isSoftEmptyLine("JMB {{f1_jmb}}", fields, pack.fields, "me")).toBe(false);
    // Lines without blanks, and lines with any other blank, always print.
    expect(isSoftEmptyLine("potpis {{sig}}", fields, pack.fields, "me")).toBe(false);
    expect(isSoftEmptyLine("adresa {{f1_addr}}", fields, pack.fields, "me")).toBe(false);
  });

  it("has a passport line for every founder and for the authorised person, in both languages", () => {
    const form = pack.forms.find((f) => f.id === "02")!;
    const ids = formFieldIds(form, "me");
    for (const who of ["f1", "f2", "f3", "f4", "f5", "rep"]) {
      expect(ids).toContain(`${who}_pass`);
      expect(ids).toContain(`${who}_state`);
      expect(pack.fields[`${who}_pass`].soft).toBe(true);
    }
    expect(formFieldIds(form, "en")).toEqual(ids);
  });
});

describe("resolveFields", () => {
  it("makes a person blank follow the chosen founder", () => {
    const fields = initialFields(pack);
    fields.f2_name = sameEverywhere("Ana Anić");
    fields.f2_jmb = sameEverywhere("0101990000000");
    fields.rep_of = sameEverywhere("f2");
    const shown = resolveFields(pack, fields);
    expect(shown.rep_name.me).toBe("Ana Anić");
    expect(shown.rep_jmb.en).toBe("0101990000000");
    expect(shown.rep_addr.me).toBe(fields.f2_addr.me);
    // A foreign founder's passport details follow as well.
    fields.f2_pass = sameEverywhere("X0000002");
    fields.f2_state = sameEverywhere("Italija");
    const foreign = resolveFields(pack, fields);
    expect(foreign.rep_pass.me).toBe("X0000002");
    expect(foreign.rep_state.me).toBe("Italija");
    expect(shown.chair.me).toBe("[Ime i prezime]");
    expect(fields.rep_name.me).toBe("[Ime i prezime]");
  });
});

describe("four languages", () => {
  it("reads an older two-language row and marks the new languages as waiting", () => {
    const base = initialFields(pack);
    const org = normalizeFieldState({ me: "NVU", en: "NGA", stale: "en" }, pack.fields.org, base.org);
    expect(org).toEqual({ me: "NVU", en: "NGA", ru: "", tr: "", stale: expect.arrayContaining(["en", "ru", "tr"]) });
    const jmb = normalizeFieldState({ me: "123", en: "123", stale: null }, pack.fields.f1_jmb, base.f1_jmb);
    expect(jmb).toEqual({ me: "123", en: "123", ru: "123", tr: "123", stale: [] });
  });

  it("extracts a form's texts by path and a draft's English elements", () => {
    const texts = docTexts(pack, "form:02");
    expect(texts.t).toBe("Decision on founding");
    expect(Object.keys(texts).some((k) => /^b\d+\.\d+$/.test(k))).toBe(true);
    const draft = docTexts(pack, "draft:impressum");
    expect(Object.values(draft).every((v) => !/^<p>/.test(v))).toBe(true);
    expect(Object.keys(docTexts(pack, "labels"))).toContain("f:f1_jmb.h");
  });

  it("splits html into top-level elements and checks placeholders survive translation", () => {
    expect(splitTopLevel('<h2>A</h2>\n<p class="en">x<br>y</p><div class="tablewrap"><table><tr><td>1</td></tr></table></div>')).toHaveLength(3);
    expect(keepsPlaceholders("Osnivač {{f1_name}} {{sig}}", "Kurucu {{f1_name}} {{sig}}")).toBe(true);
    expect(keepsPlaceholders("Osnivač {{f1_name}} {{sig}}", "Kurucu {{f1name}} {{sig}}")).toBe(false);
  });
});

describe("sanitizeBlockText", () => {
  it("keeps the template tags and drops the rest", () => {
    expect(sanitizeBlockText('a <b>b</b><br>c <script>x</script><span onclick="y">d</span> {{org}}')).toBe("a <b>b</b><br>c xd {{org}}");
  });
});

describe("draft marks", () => {
  it("marks placeholders blue and edited paragraphs pink, and strips both for saving", async () => {
    const { decorateDraft, draftOriginals, stripDraftMarks } = await import("./legal-pack");
    const shipped = '<h2>1. Svrha</h2>\n<p>Rok je [[PLACEHOLDER: broj]] dana.</p>\n<p class="en">The deadline is [[PLACEHOLDER: number]] days.</p>';
    const originals = draftOriginals(shipped);
    const decorated = decorateDraft(shipped, originals);
    expect(decorated).toContain('<p>Rok je <span class="todo">[[PLACEHOLDER: broj]]</span> dana.</p>');
    expect(decorated).not.toContain("changed");
    const edited = decorateDraft(shipped.replace("Rok je [[PLACEHOLDER: broj]] dana.", "Rok je 30 dana."), originals);
    expect(edited).toContain('<p class="changed">Rok je 30 dana.</p>');
    expect(edited).toContain('<p class="en">The deadline is <span class="todo">');
    expect(stripDraftMarks(edited)).toBe(shipped.replace("Rok je [[PLACEHOLDER: broj]] dana.", "Rok je 30 dana."));
    expect(stripDraftMarks(decorateDraft(decorated, originals))).toBe(shipped);
  });

  it("sets the statute's bulleted lines as a list, on the template and on an edited copy of it", () => {
    const statute = pack.forms.find((f) => f.id === "04a")!;
    const marks = bulletItems(statute.blocks);
    expect(marks.filter(Boolean).length).toBeGreaterThanOrEqual(40);
    // every list follows the line that introduces it, and that line is not part of the list
    statute.blocks.forEach((block, i) => {
      if (!marks[i] || marks[i - 1]) return;
      const lead = statute.blocks[i - 1];
      expect(lead.type === "p" && lead.me.trim().endsWith(":")).toBe(true);
    });
    const powers = statute.blocks.findIndex((b) => b.type === "p" && b.me.startsWith("Ovlašćenje Skupštine"));
    expect(marks[powers]).toBe(false);
    expect(marks[powers + 1]).toBe(true);
    // a copy saved before the template knew about lists has the same blocks without the marks
    const saved = statute.blocks.map((b) => (b.type === "p" ? { type: b.type, me: `${b.me} (edited)`, en: b.en } : b)) as typeof statute.blocks;
    expect(bulletItems(saved).some(Boolean)).toBe(false);
    expect(bulletItems(saved, statute.blocks)).toEqual(marks);
    // a copy of another length cannot be matched place for place, and is left alone
    expect(bulletItems(saved.slice(1), statute.blocks).some(Boolean)).toBe(false);
  });

  describe("registration as a foundation", () => {
    const foundation = pack.forms.filter((f) => f.section === "foundation");
    const articles = (id: string) => pack.forms.find((f) => f.id === id)!.blocks.filter((b) => b.type === "h3" && /^Član \d+$/.test(b.me)).map((b) => (b as { me: string }).me);
    const texts = (id: string) => pack.forms.find((f) => f.id === id)!.blocks.flatMap((b) => (b.type === "p" ? [b.me] : []));

    it("is a set of its own: the decision, the application, the two statutes and the minutes, with its guide", () => {
      expect(foundation.map((f) => `${f.label} ${f.id}`)).toEqual(["02 02f", "03 03f", "04 04f", "04a 04g", "05 05f"]);
      expect(pack.foundationGuide?.html).toContain("CHECK");
      expect(guideOf(pack, FOUNDATION_GUIDE)).toBe(pack.foundationGuide);
      expect(guideOf(pack, "guide")).toBe(pack.guide);
      expect(guideOf(pack, "02f")).toBeUndefined();
    });

    it("lists each document under its own section", () => {
      for (const f of foundation) expect(sectionOfDoc(pack, f.id)).toBe("foundation");
      expect(sectionOfDoc(pack, FOUNDATION_GUIDE)).toBe("foundation");
      expect(sectionOfDoc(pack, "02")).toBe("registration");
      expect(sectionOfDoc(pack, "guide")).toBe("registration");
    });

    it("shares no blank with the association, so filling one registration never changes the other", () => {
      const used = new Set(foundation.flatMap((f) => (["me", "en"] as const).flatMap((l) => formFieldIds(f, l))));
      expect([...used].filter((id) => id !== "sig" && !id.startsWith("fd_"))).toEqual([]);
      const theirs = new Set(pack.forms.filter((f) => !f.section).flatMap((f) => formFieldIds(f, "me")));
      expect([...theirs].filter((id) => id.startsWith("fd_"))).toEqual([]);
      // the name is not invented: it must differ from the association's and is the founder's to give
      expect(isIncomplete(pack.fields.fd_org.value.me)).toBe(true);
    });

    it("keeps the template statute's 28 articles, and adds one for the founder's rights in the draft", () => {
      expect(articles("04f")).toEqual(Array.from({ length: 28 }, (_, i) => `Član ${i + 1}`));
      expect(articles("04g")).toEqual(Array.from({ length: 29 }, (_, i) => `Član ${i + 1}`));
      expect(texts("04f")).toContain("imenuje i razrješava dužnosti lice ovlašćeno za zastupanje;");
      expect(texts("04g")).not.toContain("imenuje i razrješava dužnosti lice ovlašćeno za zastupanje;");
      expect(texts("04g")).toContain("imenuje i razrješava lice ovlašćeno za zastupanje;");
      expect(texts("04g")).toContain("O izmjenama i dopunama Statuta odlučuje osnivač fondacije.");
      // the draft says so itself, in both languages
      const note = pack.forms.find((f) => f.id === "04g")!.note;
      expect(note.me).toContain("advokat");
      expect(note.en).toContain("lawyer");
    });

    it("leaves the passport line of a citizen, and the JMB of a foreign founder, off the page", () => {
      const fields = initialFields(pack);
      const passport = "broj pasoša {{fd_f_pass}}, država izdavaoca pasoša {{fd_f_state}}";
      expect(isSoftEmptyLine(passport, fields, pack.fields, "me")).toBe(true);
      expect(isSoftEmptyLine("JMB {{fd_f_jmb}}", fields, pack.fields, "me")).toBe(false);
      fields.fd_f_pass = { ...fields.fd_f_pass, me: "P1234567" };
      fields.fd_f_state = { ...fields.fd_f_state, me: "Njemačka" };
      expect(isSoftEmptyLine(passport, fields, pack.fields, "me")).toBe(false);
      expect(isOptionalEmpty("fd_f_jmb", fields, pack.fields, "me")).toBe(true);
      expect(isSoftEmptyLine("JMB {{fd_f_jmb}}", fields, pack.fields, "me")).toBe(true);
    });

    it("accepts saved translations of the foundation's forms and guide", () => {
      for (const key of ["i18n:form:02f:ru", "i18n:form:04g:ru", "i18n:fguide:ru", "i18n:form:04a:ru", "i18n:guide:ru"]) expect(I18N_KEY.test(key)).toBe(true);
      expect(I18N_KEY.test("i18n:form:02ff:ru")).toBe(false);
      expect(docTexts(pack, "labels")["fguide.t"]).toBe(pack.foundationGuide!.title.en);
      expect(Object.keys(docTexts(pack, FOUNDATION_GUIDE)).length).toBeGreaterThan(20);
    });
  });
});
