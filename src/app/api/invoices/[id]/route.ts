import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { getOwnerIdFromCookies } from "@/lib/auth";
import { InvoiceDraftUpdateSchema, ClientSnapshotSchema, InvoiceItemSchema, PaymentInputSchema } from "@/lib/validations";
import { z } from "zod";
import Invoice from "@/models/Invoice";

// ─────────────────────────────────────────────
// Helper
// ─────────────────────────────────────────────

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

type RouteContext = { params: Promise<{ id: string }> };

// ─────────────────────────────────────────────
// GET /api/invoices/:id
// ─────────────────────────────────────────────

export async function GET(
  _req: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  try {
    const ownerId = await getOwnerIdFromCookies();
    if (!ownerId) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 }
      );
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 }
      );
    }

    await connectDB();

    const invoice = await Invoice.findOne({
      _id: id,
      ownerId,
    }).lean();

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: "Rechnung nicht gefunden" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: invoice }, { status: 200 });
  } catch (error) {
    console.error("[GET /api/invoices/:id]", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────
// PUT /api/invoices/:id
// Solo editable si status=draft y locked=false
// ─────────────────────────────────────────────

export async function PUT(
  req: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  try {
    const ownerId = await getOwnerIdFromCookies();
    if (!ownerId) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 }
      );
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 }
      );
    }

    const raw = await req.json();
    const parsed = InvoiceDraftUpdateSchema.safeParse(raw);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validierungsfehler",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    await connectDB();

    const invoice = await Invoice.findOne({ _id: id, ownerId });

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: "Rechnung nicht gefunden" },
        { status: 404 }
      );
    }

    if (invoice.status !== "draft" || invoice.locked) {
      return NextResponse.json(
        { success: false, error: "Rechnung ist gesperrt" },
        { status: 409 }
      );
    }

    const { clientId, items, dueAt, footerText } = parsed.data;

    if (clientId !== undefined) invoice.clientId = new mongoose.Types.ObjectId(clientId);
    if (items !== undefined) invoice.items = items;
    if (dueAt !== undefined) invoice.dueAt = dueAt;
    if (footerText !== undefined) invoice.footerText = footerText;

    await invoice.save();

    return NextResponse.json({ success: true, data: invoice }, { status: 200 });
  } catch (error) {
    console.error("[PUT /api/invoices/:id]", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────
// DELETE /api/invoices/:id
// Solo si status=draft → status=canceled, locked=true
// ─────────────────────────────────────────────

export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  try {
    const ownerId = await getOwnerIdFromCookies();
    if (!ownerId) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 }
      );
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 }
      );
    }

    await connectDB();

    const invoice = await Invoice.findOne({ _id: id, ownerId }).lean();

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: "Rechnung nicht gefunden" },
        { status: 404 }
      );
    }

    if (invoice.status !== "draft") {
      return NextResponse.json(
        { success: false, error: "Rechnung ist gesperrt" },
        { status: 409 }
      );
    }

    await Invoice.updateOne(
      { _id: id, ownerId },
      { $set: { status: "canceled", locked: true } }
    );

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("[DELETE /api/invoices/:id]", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────
// PATCH /api/invoices/:id
// Edita campos de la factura (cualquier status).
// Campos aceptados: clientSnapshot, invoiceNumber, items,
//   issuedAt, dueAt, footerText, serviceDate, payments, status
// ─────────────────────────────────────────────

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  try {
    const ownerId = await getOwnerIdFromCookies();
    if (!ownerId) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 }
      );
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 }
      );
    }

    const raw = await req.json();
    const setOps: Record<string, unknown> = {};
    const unsetOps: Record<string, 1> = {};

    if (raw.clientSnapshot !== undefined) {
      const parsed = ClientSnapshotSchema.safeParse(raw.clientSnapshot);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: "Validierungsfehler", details: parsed.error.flatten().fieldErrors },
          { status: 400 }
        );
      }
      setOps.clientSnapshot = parsed.data;
    }

    if (raw.invoiceNumber !== undefined) {
      const num = String(raw.invoiceNumber).trim();
      if (!num) {
        return NextResponse.json(
          { success: false, error: "Rechnungsnummer darf nicht leer sein" },
          { status: 400 }
        );
      }
      setOps.invoiceNumber = num;
    }

    if (raw.items !== undefined) {
      const parsed = z.array(InvoiceItemSchema).min(1).safeParse(raw.items);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: "Ungültige Positionen", details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      const subtotal = Math.round(
        parsed.data.reduce((sum, item) => sum + item.qty * item.unitPrice, 0) * 100
      ) / 100;
      if (subtotal < 0) {
        return NextResponse.json(
          { success: false, error: "Gesamtbetrag darf nicht negativ sein." },
          { status: 422 }
        );
      }
      setOps.items    = parsed.data;
      setOps.subtotal = subtotal;
      setOps.total    = subtotal;
    }

    if (raw.dueAt !== undefined) {
      if (raw.dueAt === null || raw.dueAt === "") {
        unsetOps.dueAt = 1;
      } else {
        const d = new Date(raw.dueAt);
        if (isNaN(d.getTime())) {
          return NextResponse.json({ success: false, error: "Ungültiges Fälligkeitsdatum" }, { status: 400 });
        }
        setOps.dueAt = d;
      }
    }

    if (raw.issuedAt !== undefined) {
      const d = new Date(raw.issuedAt);
      if (isNaN(d.getTime())) {
        return NextResponse.json({ success: false, error: "Ungültiges Rechnungsdatum" }, { status: 400 });
      }
      setOps.issuedAt = d;
    }

    if (raw.footerText !== undefined) {
      setOps.footerText = String(raw.footerText).trim();
    }

    if (raw.serviceDate !== undefined) {
      const sd = String(raw.serviceDate).trim();
      if (sd) {
        setOps.serviceDate = sd;
      } else {
        unsetOps.serviceDate = 1;
      }
    }

    if (raw.payments !== undefined) {
      const parsed = z.array(PaymentInputSchema).safeParse(raw.payments);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: "Ungültige Zahlungsdaten", details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      setOps.payments = parsed.data;
    }

    // ── Cambio de estado (issued ↔ paid) ──────────────────────────────
    if (raw.status !== undefined) {
      const newStatus = String(raw.status);
      const allowedNew = ["issued", "paid"];
      if (!allowedNew.includes(newStatus)) {
        return NextResponse.json(
          { success: false, error: "Ungültiger Statuswechsel." },
          { status: 400 }
        );
      }
      setOps.status = newStatus;
      if (newStatus === "paid") {
        setOps.paidAt = raw.paidAt ? new Date(raw.paidAt) : new Date();
      } else if (newStatus === "issued") {
        unsetOps.paidAt = 1;
      }
    }

    if (Object.keys(setOps).length === 0 && Object.keys(unsetOps).length === 0) {
      return NextResponse.json(
        { success: false, error: "Keine Änderungen übergeben" },
        { status: 400 }
      );
    }

    await connectDB();

    // ── Historial de revisiones (GoBD) ───────────────────────────────
    // Si se modifican posiciones, textos o fechas → guardar estado anterior
    const needsRevision =
      setOps.items !== undefined ||
      setOps.footerText !== undefined ||
      setOps.serviceDate !== undefined ||
      unsetOps.serviceDate !== undefined;

    const mongoUpdate: Record<string, unknown> = {};

    if (needsRevision) {
      const current = await Invoice.findOne({ _id: id, ownerId }).lean();
      if (current) {
        const revision = {
          correctedAt: new Date(),
          items:       current.items,
          subtotal:    current.subtotal,
          total:       current.total,
          footerText:  current.footerText,
          serviceDate: current.serviceDate,
        };
        // Guardar en historial, máximo 10 revisiones
        mongoUpdate.$push = {
          revisions: { $each: [revision], $slice: -10 },
        };
        setOps.correctedAt = new Date();
      }
    }

    if (Object.keys(setOps).length > 0)   mongoUpdate.$set   = setOps;
    if (Object.keys(unsetOps).length > 0)  mongoUpdate.$unset = unsetOps;

    const invoice = await Invoice.findOneAndUpdate(
      { _id: id, ownerId },
      mongoUpdate,
      { new: true }
    ).lean();

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: "Rechnung nicht gefunden" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: invoice }, { status: 200 });
  } catch (error) {
    console.error("[PATCH /api/invoices/:id]", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 }
    );
  }
}