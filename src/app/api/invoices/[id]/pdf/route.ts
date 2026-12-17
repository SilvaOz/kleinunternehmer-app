export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { renderToStream } from "@react-pdf/renderer";
import type { Readable } from "stream";
import { createElement } from "react";
import fs from "fs";
import path from "path";
import { connectDB } from "@/lib/db";
import { getOwnerIdFromCookies } from "@/lib/auth";
import Invoice from "@/models/Invoice";
import User from "@/models/User";
import InvoicePDF from "@/services/pdf/InvoicePDF";
import type { IInvoiceLean } from "@/services/pdf/InvoicePDF";
import type { ICompanySettings } from "@/models/User";

function resolveLogoDataUri(storedLogoUrl?: string): string | undefined {
  if (storedLogoUrl?.startsWith("data:") || storedLogoUrl?.startsWith("http")) {
    return storedLogoUrl;
  }
  const relativePath = storedLogoUrl ?? "/logos/devos-logo.png";
  const absPath = path.join(process.cwd(), "public", relativePath);
  if (fs.existsSync(absPath)) {
    const data = fs.readFileSync(absPath);
    return `data:image/png;base64,${data.toString("base64")}`;
  }
  return undefined;
}

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id);
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _req: NextRequest,
  { params }: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await params;

    const ownerId = await getOwnerIdFromCookies();
    if (!ownerId) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 }
      );
    }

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

    if (invoice.status === "draft" || !invoice.clientSnapshot) {
      return NextResponse.json(
        {
          success: false,
          error: "PDF ist nur für ausgestellte Rechnungen verfügbar.",
        },
        { status: 409 }
      );
    }

    const user = await User.findById(ownerId).select("-passwordHash").lean();

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Benutzer nicht gefunden" },
        { status: 404 }
      );
    }

    const invoiceLean: IInvoiceLean = {
      _id:                  invoice._id.toString(),
      invoiceNumber:        invoice.invoiceNumber,
      status:               invoice.status,
      issuedAt:             invoice.issuedAt ? new Date(invoice.issuedAt) : undefined,
      dueAt:                invoice.dueAt    ? new Date(invoice.dueAt)    : undefined,
      paidAt:               invoice.paidAt   ? new Date(invoice.paidAt)   : undefined,
      locked:               invoice.locked,
      items:                invoice.items.map((item) => ({
        title:     item.title,
        lines:     item.lines ?? [],
        qty:       item.qty,
        unitPrice: item.unitPrice,
      })),
      clientSnapshot:       invoice.clientSnapshot,
      currency:             invoice.currency,
      subtotal:             invoice.subtotal,
      total:                invoice.total,
      kleinunternehmerText: invoice.kleinunternehmerText,
      footerText:           invoice.footerText,
      serviceDate:          invoice.serviceDate,
      payments:             invoice.payments?.map((p) => ({
        date:        p.date,
        amount:      p.amount,
        description: p.description,
      })),
      stornoOf:             invoice.stornoOf?.toString(),
      stornoId:             invoice.stornoId?.toString(),
    };

    const company: ICompanySettings = {
      name:          user.company.name,
      street:        user.company.street,
      zip:           user.company.zip,
      city:          user.company.city,
      country:       user.company.country,
      email:         user.company.email,
      phone:         user.company.phone,
      taxNumber:     user.company.taxNumber,
      iban:          user.company.iban,
      bic:           user.company.bic,
      bankName:      user.company.bankName,
      accountHolder: user.company.accountHolder,
      logoUrl:       resolveLogoDataUri(user.company.logoUrl),
    };

    console.log("[pdf] starting render for invoice", invoice.invoiceNumber);
    const stream = await renderToStream(
      createElement(InvoicePDF, { invoice: invoiceLean, company }) as any
    ) as Readable;

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", reject);
    });

    console.log("[pdf] buffer size", buffer.length);

    if (!buffer || buffer.length === 0) {
      console.error("[pdf] empty buffer returned");
      return NextResponse.json(
        { success: false, error: "PDF konnte nicht generiert werden" },
        { status: 500 }
      );
    }

    const filename = `Rechnung-${invoice.invoiceNumber}.pdf`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":        "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("[GET /api/invoices/:id/pdf]", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 }
    );
  }
}