import { describe, expect, it } from "vitest";

import { fillMessage, paymentState, reminderDraft, shownAmountCents } from "@/lib/registrations";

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
});
