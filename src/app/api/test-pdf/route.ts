/**
 * GET  /api/test-pdf  → factura con posición negativa, 2 pagos, estado "paid"
 * POST /api/test-pdf  → factura antigua sin campos nuevos (backward compat)
 *
 * Solo para pruebas locales — no requiere autenticación.
 */

import { NextResponse } from "next/server";
import { createElement } from "react";
import { renderToStream } from "@react-pdf/renderer";
import type { Readable } from "stream";
import InvoicePDF from "@/services/pdf/InvoicePDF";
import type { IInvoiceLean } from "@/services/pdf/InvoicePDF";
import type { ICompanySettings } from "@/models/User";

export const runtime = "nodejs";

async function streamToPdf(invoice: IInvoiceLean, company: ICompanySettings): Promise<Buffer> {
  const stream = await renderToStream(
    createElement(InvoicePDF, { invoice, company }) as any
  ) as Readable;

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on("data", (c: Buffer) => chunks.push(c));
    stream.on("end",  ()         => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

// ── GET — factura de prueba con posición negativa + pagos + bezahlt ────────

export async function GET(): Promise<NextResponse> {
  const company: ICompanySettings = {
    name:          "DevOs Web",
    street:        "Musterstraße 12",
    zip:           "04109",
    city:          "Leipzig",
    country:       "Deutschland",
    taxNumber:     "12/345/67890",
    iban:          "DE89 3704 0044 0532 0130 00",
    bic:           "COBADEFFXXX",
    bankName:      "Commerzbank Leipzig",
    accountHolder: "Oscar Enrique Silva Sanchez",
  };

  const invoice: IInvoiceLean = {
    _id:           "test-999",
    invoiceNumber: "2026-999",
    status:        "paid",
    issuedAt:      new Date("2026-12-17"),
    dueAt:         new Date("2026-12-31"),
    paidAt:        new Date("2026-12-17"),
    locked:        true,
    serviceDate:   "01.10.2026 bis 17.12.2026",

    clientSnapshot: {
      companyName: "Musterfirma GmbH",
      contactName: "Max Mustermann",
      street:      "Beispielweg 7",
      zip:         "10115",
      city:        "Berlin",
      country:     "Deutschland",
    },

    items: [
      {
        title:     "Webentwicklung – Monat Oktober bis Dezember 2026",
        lines:     [
          "Frontend-Entwicklung (React / Next.js)",
          "API-Integration und Datenbankanbindung",
        ],
        qty:       1,
        unitPrice: 1_500,
      },
      {
        title:     "Abzüglich Guthaben aus Überzahlung vom 24.11.2026",
        qty:       1,
        unitPrice: -155,
      },
    ],

    currency: "EUR",
    subtotal: 1_345,
    total:    1_345,

    kleinunternehmerText: "Gemäß §19 UStG wird keine Umsatzsteuer berechnet.",
    footerText: "Herzlichen Dank für Ihr Vertrauen und die Zusammenarbeit!",

    payments: [
      {
        date:        new Date("2026-11-15"),
        amount:      672.5,
        description: "Erste Hälfte, bezahlt am 15.11.2026",
      },
      {
        date:        new Date("2026-12-17"),
        amount:      672.5,
        description: "Zweite Hälfte, bezahlt am 17.12.2026",
      },
    ],
  };

  const buffer = await streamToPdf(invoice, company);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":        "application/pdf",
      "Content-Disposition": 'inline; filename="test-bezahlt-2026-999.pdf"',
    },
  });
}

// ── POST — factura antigua sin los campos nuevos (backward compat) ─────────

export async function POST(): Promise<NextResponse> {
  const company: ICompanySettings = {
    name:    "DevOs Web",
    street:  "Musterstraße 12",
    zip:     "04109",
    city:    "Leipzig",
    country: "Deutschland",
    taxNumber: "12/345/67890",
    iban:    "DE89 3704 0044 0532 0130 00",
    bic:     "COBADEFFXXX",
  };

  // Sin serviceDate, payments, correctedAt, revisions — igual que antes del cambio
  const oldInvoice: IInvoiceLean = {
    _id:           "old-001",
    invoiceNumber: "2026-001",
    status:        "issued",
    issuedAt:      new Date("2026-03-01"),
    dueAt:         new Date("2026-03-15"),
    locked:        true,
    clientSnapshot: {
      companyName: "Altkunde AG",
      street:      "Altstraße 1",
      zip:         "80331",
      city:        "München",
      country:     "Deutschland",
    },
    items: [{ title: "Webdesign März 2026", qty: 1, unitPrice: 450 }],
    currency: "EUR",
    subtotal: 450,
    total:    450,
    kleinunternehmerText: "Gemäß §19 UStG wird keine Umsatzsteuer berechnet.",
    footerText: "Vielen Dank für Ihren Auftrag.",
  };

  const buffer = await streamToPdf(oldInvoice, company);

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":        "application/pdf",
      "Content-Disposition": 'inline; filename="test-alt-2026-001.pdf"',
    },
  });
}
