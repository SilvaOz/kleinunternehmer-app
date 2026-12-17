import { describe, it, expect } from "vitest";
import { safeRound2 } from "@/lib/formatters";

// ─────────────────────────────────────────────
// Lógica pura de cálculo de totales
// (misma que InvoiceSchema pre-save)
// ─────────────────────────────────────────────

function calcTotal(items: { qty: number; unitPrice: number }[]): number {
  return Math.round(items.reduce((s, i) => s + i.qty * i.unitPrice, 0) * 100) / 100;
}

function calcOpenAmount(total: number, payments: { amount: number }[]): number {
  const paidTotal = payments.reduce((s, p) => s + p.amount, 0);
  return safeRound2(total - paidTotal);
}

// ─────────────────────────────────────────────
// Tests: calcTotal
// ─────────────────────────────────────────────

describe("calcTotal – positive items", () => {
  it("single item", () => {
    expect(calcTotal([{ qty: 1, unitPrice: 500 }])).toBe(500);
  });

  it("multiple items", () => {
    expect(calcTotal([
      { qty: 1,  unitPrice: 1_000 },
      { qty: 2,  unitPrice: 250  },
      { qty: 10, unitPrice: 9.9  },
    ])).toBe(1_599);
  });

  it("rounds to 2 decimal places", () => {
    expect(calcTotal([{ qty: 3, unitPrice: 0.1 }])).toBe(0.3);
  });
});

describe("calcTotal – negative items (Gutschriften, Abzüge)", () => {
  it("single negative item (Abzüglich Guthaben aus Überzahlung)", () => {
    expect(calcTotal([{ qty: 1, unitPrice: -155 }])).toBe(-155);
  });

  it("positive + negative = correct subtraction", () => {
    expect(calcTotal([
      { qty: 1, unitPrice: 500   },
      { qty: 1, unitPrice: -155  },
    ])).toBe(345);
  });

  it("invoice with service + discount", () => {
    expect(calcTotal([
      { qty: 1, unitPrice: 1_000 },
      { qty: 1, unitPrice: -100  }, // 10 % Rabatt
    ])).toBe(900);
  });

  it("storno: all items negative", () => {
    expect(calcTotal([
      { qty: 1, unitPrice: -500 },
      { qty: 2, unitPrice: -100 },
    ])).toBe(-700);
  });

  it("negative unit price with qty > 1", () => {
    expect(calcTotal([{ qty: 3, unitPrice: -50 }])).toBe(-150);
  });
});

describe("calcTotal – edge cases", () => {
  it("empty items list", () => {
    expect(calcTotal([])).toBe(0);
  });

  it("zero unitPrice", () => {
    expect(calcTotal([{ qty: 5, unitPrice: 0 }])).toBe(0);
  });

  it("floating point safety (classic 0.1 + 0.2)", () => {
    expect(calcTotal([
      { qty: 1, unitPrice: 0.1 },
      { qty: 1, unitPrice: 0.2 },
    ])).toBe(0.3); // must NOT be 0.30000000000000004
  });
});

// ─────────────────────────────────────────────
// Tests: calcOpenAmount (Schlussrechnung)
// ─────────────────────────────────────────────

describe("calcOpenAmount – payments", () => {
  it("no payments → open = total", () => {
    expect(calcOpenAmount(1_000, [])).toBe(1_000);
  });

  it("partial payment", () => {
    expect(calcOpenAmount(1_000, [{ amount: 500 }])).toBe(500);
  });

  it("two payments = fully paid", () => {
    expect(calcOpenAmount(1_000, [{ amount: 500 }, { amount: 500 }])).toBe(0);
  });

  it("overpayment → negative open amount", () => {
    expect(calcOpenAmount(1_000, [{ amount: 1_200 }])).toBe(-200);
  });
});

// ─────────────────────────────────────────────
// Tests: safeRound2
// ─────────────────────────────────────────────

describe("safeRound2", () => {
  it("rounds up at .5", () => {
    expect(safeRound2(1.555)).toBe(1.56);
  });

  it("negative numbers", () => {
    expect(safeRound2(-155.0)).toBe(-155);
    // Math.round(-12.5) = -12 (rounds toward +∞ in JS) → -0.12 is correct
    expect(safeRound2(-0.125)).toBe(-0.12);
    expect(safeRound2(-0.126)).toBe(-0.13);
  });

  it("whole number", () => {
    expect(safeRound2(100)).toBe(100);
  });
});

// ─────────────────────────────────────────────
// Tests: backward compat — invoice without new fields
// ─────────────────────────────────────────────

describe("backward compat – old invoice without new fields", () => {
  const oldInvoice = {
    items:    [{ qty: 1, unitPrice: 450 }],
    subtotal: 450,
    total:    450,
    // serviceDate, payments, correctedAt, revisions all ABSENT
  };

  it("calcTotal matches stored total", () => {
    expect(calcTotal(oldInvoice.items)).toBe(oldInvoice.total);
  });

  it("payments defaults to empty → openAmount equals total", () => {
    const payments = (oldInvoice as { payments?: { amount: number }[] }).payments ?? [];
    expect(calcOpenAmount(oldInvoice.total, payments)).toBe(450);
  });

  it("status=paid check works without paidAt", () => {
    const inv = { status: "issued" } as { status: string; paidAt?: string };
    expect(inv.status === "paid").toBe(false);
  });
});
