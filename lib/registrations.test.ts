import { describe, expect, it } from "vitest";

import { staffMessageHtml } from "@/lib/email/staff-message";
import { pledgeDraft, pledgePaymentUrl } from "@/lib/pledge-message";
import { eventPhotosUrl, fillMessage, paymentState, photosDraft, reminderDraft, shownAmountCents } from "@/lib/registrations";

describe("registrations", () => {
  it("says where a contribution stands", () => {
    expect(paymentState({ status: "pending", amount_due_cents: 500 })).toBe("pending");
    expect(paymentState({ status: "confirmed", amount_due_cents: 500, amount_paid_cents: 500 })).toBe("paid");
    expect(paymentState({ status: "confirmed", amount_due_cents: 0, amount_paid_cents: 0 })).toBe("none");
    expect(paymentState({ status: "pending", amount_due_cents: 0 })).toBe("none");
    expect(paymentState({ status: "cancelled", amount_due_cents: 500 })).toBe("cancelled");
  });

  it("shows what came in once it has, else what was pledged", () => {
    expect(shownAmountCents({ status: "pending", amount_due_cents: 500, amount_paid_cents: 0 })).toBe(500);
    expect(shownAmountCents({ status: "confirmed", amount_due_cents: 500, amount_paid_cents: 700 })).toBe(700);
    expect(shownAmountCents({ status: "confirmed", amount_due_cents: 500, amount_paid_cents: 0 })).toBe(500);
  });

  it("fills in each person's details and leaves other braces alone", () => {
    const values = { name: "Ana", event: "Hot Chocolate Day", amount: "€5", reference: "SM-1226-8160" };
    expect(fillMessage("Hi {name}, {amount} for {event}: {reference}. {other} {name}", values)).toBe("Hi Ana, €5 for Hot Chocolate Day: SM-1226-8160. {other} Ana");
  });

  it("drafts a reminder with the bank details, or says they will follow", () => {
    const withBank = reminderDraft("en", { name: "Santamore NVU", iban: "ME25 5050 0001 2345 6789 51" });
    expect(withBank.body).toContain("IBAN ME25 5050 0001 2345 6789 51");
    expect(withBank.body).toContain("{reference}");
    expect(withBank.body).not.toContain("{iban}");
    const without = reminderDraft("me", null);
    expect(without.body).toContain("Naš bankovni račun se otvara");
    expect(without.subject).toBe("Vaš prilog za {event}");
  });

  it("offers a photos message that links to the event's Photos tab", () => {
    const draft = photosDraft("en");
    expect(draft.subject).toBe("Photos from {event}");
    expect(draft.body).toContain("{photos}");
    expect(photosDraft("me").body).toContain("{photos}");
    expect(photosDraft("ru").body).toContain("{photos}");
    const url = eventPhotosUrl("https://www.santamore.me", "en", "charity-ball");
    expect(url).toBe("https://www.santamore.me/en/dogadjaji/charity-ball#photos");
    expect(fillMessage(draft.body, { name: "Ana", event: "Charity Ball", photos: url })).toContain("\n\nhttps://www.santamore.me/en/dogadjaji/charity-ball#photos\n\n");
  });

  it("asks for an open pledge, with the link and the reference left for each person", () => {
    const without = pledgeDraft("en", null);
    expect(without.subject).toBe("Your pledge to {page}");
    for (const field of ["{name}", "{amount}", "{page}", "{link}", "{reference}"]) expect(without.body).toContain(field);
    expect(without.body).toContain("or more");
    expect(without.body).not.toContain("IBAN");
    const withBank = pledgeDraft("me", { name: "Santamore NVU", iban: "ME25 5050 0001 2345 6789 51" });
    expect(withBank.body).toContain("IBAN ME25 5050 0001 2345 6789 51");
    expect(withBank.body).not.toContain("{iban}");
    expect(pledgeDraft("ru", null).body).toContain("{link}");
  });

  it("sends a pledger to the page they pledged on until there is a payment page", () => {
    expect(pledgePaymentUrl("https://www.santamore.me", "en", { fundraiserSlug: "jana", campaignSlug: "santamore-26" })).toBe("https://www.santamore.me/en/f/jana");
    expect(pledgePaymentUrl("https://www.santamore.me", "me", { fundraiserSlug: null, campaignSlug: "santamore-26" })).toBe("https://www.santamore.me/me/kampanje/santamore-26");
    expect(pledgePaymentUrl("https://www.santamore.me", "ru", { fundraiserSlug: null, campaignSlug: null })).toBe("https://www.santamore.me/ru");
  });

  it("fills only the fields it is given", () => {
    expect(fillMessage("{name} gives {amount} to {page}: {link} {event}", { name: "Ana", amount: "€50", page: "Jana runs", link: "https://x.test/f/jana" })).toBe("Ana gives €50 to Jana runs: https://x.test/f/jana {event}");
    expect(fillMessage("{constructor} {toString}", { name: "Ana" })).toBe("{constructor} {toString}");
  });

  it("writes the email body as paragraphs, escaped, with web addresses as links", () => {
    const html = staffMessageHtml("Hi <Ana> & co,\nsecond line\n\nSee https://www.santamore.me/en/dogadjaji/ball#photos.\n\nThanks");
    expect(html).toContain("<p>Hi &lt;Ana&gt; &amp; co,<br>second line</p>");
    expect(html).toContain('<a href="https://www.santamore.me/en/dogadjaji/ball#photos" style="color:#0e3a46;">https://www.santamore.me/en/dogadjaji/ball#photos</a>.</p>');
    expect(html).toContain("<p>Thanks</p>");
  });
});
