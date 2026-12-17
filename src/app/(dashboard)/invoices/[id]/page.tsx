"use client";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import styles from "./detail.module.css";

const fmt = (n: number) =>
  new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);

function fmtDate(d?: string) {
  if (!d) return "–";
  return new Date(d).toLocaleDateString("de-DE");
}
function fmtDateTime(d?: string) {
  if (!d) return "";
  const dt = new Date(d);
  return `${dt.toLocaleDateString("de-DE")} · ${dt.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
}
function toInputDate(d?: string) {
  return d ? new Date(d).toISOString().slice(0, 10) : "";
}

const STATUS_CFG: Record<string, { label: string; color: string; bg: string }> = {
  draft:    { label: "Entwurf",   color: "#888",    bg: "#1e1e26" },
  issued:   { label: "Offen",     color: "#f0952d", bg: "#2a1e10" },
  paid:     { label: "Bezahlt",   color: "#c8f04a", bg: "#1a2210" },
  canceled: { label: "Storniert", color: "#0dd3b8", bg: "#0e2222" },
};

type InvoiceItem = { title: string; qty: number; unitPrice: number; lines?: string[] };
type Payment     = { date: string; amount: number; description: string };
type SnapForm = {
  companyName: string;
  contactName: string;
  street: string;
  zip: string;
  city: string;
  country: string;
};
type Invoice = {
  _id: string;
  invoiceNumber: string;
  status: string;
  clientId?: string;
  issuedAt?: string;
  dueAt?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
  correctedAt?: string;
  clientSnapshot?: {
    companyName?: string;
    contactName?: string;
    street?: string;
    zip?: string;
    city?: string;
    country?: string;
  };
  items: InvoiceItem[];
  subtotal: number;
  total: number;
  currency: string;
  kleinunternehmerText?: string;
  footerText?: string;
  serviceDate?: string;
  payments?: Payment[];
  stornoOf?: string;
  stornoId?: string;
};

export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router  = useRouter();

  const [invoice,       setInvoice]       = useState<Invoice | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // ── Snap edit ──────────────────────────────────────────────────────
  const [editingSnap, setEditingSnap] = useState(false);
  const [snapForm,    setSnapForm]    = useState<SnapForm>({
    companyName: "", contactName: "", street: "", zip: "", city: "", country: "Deutschland",
  });
  const [snapSaving, setSnapSaving] = useState(false);

  // ── Número edit ────────────────────────────────────────────────────
  const [editingNumber, setEditingNumber] = useState(false);
  const [numberInput,   setNumberInput]   = useState("");
  const [numberSaving,  setNumberSaving]  = useState(false);

  // ── Items edit (Korrigieren) ───────────────────────────────────────
  const [editingItems,  setEditingItems]  = useState(false);
  const [itemsForm,     setItemsForm]     = useState<InvoiceItem[]>([]);
  const [issuedAtInput, setIssuedAtInput] = useState("");
  const [dueAtInput,    setDueAtInput]    = useState("");
  const [serviceDateInput, setServiceDateInput] = useState("");
  const [footerTextInput,  setFooterTextInput]  = useState("");
  const [itemsSaving,   setItemsSaving]   = useState(false);

  // ── Payments edit ─────────────────────────────────────────────────
  const [editingPayments, setEditingPayments] = useState(false);
  const [paymentsForm,    setPaymentsForm]    = useState<Payment[]>([]);
  const [paymentsSaving,  setPaymentsSaving]  = useState(false);
  const [newPayment, setNewPayment] = useState<Payment>({
    date: new Date().toISOString().slice(0, 10),
    amount: 0,
    description: "",
  });

  const [clientName, setClientName] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/invoices/${id}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) setInvoice(res.data);
        else setError("Rechnung nicht gefunden.");
      })
      .catch(() => setError("Fehler beim Laden."))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    if (!invoice) return;
    if (invoice.clientSnapshot) return;
    if (!invoice.clientId) return;
    fetch(`/api/clients/${invoice.clientId}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          const c = res.data;
          setClientName(c.companyName || c.contactName || null);
        }
      })
      .catch(() => {});
  }, [invoice]);

  // ── Acciones simples ───────────────────────────────────────────────
  async function doAction(action: string) {
    setActionLoading(action);
    setError(null);
    const res = await fetch(`/api/invoices/${id}/${action}`, { method: "POST" }).then((r) => r.json());
    setActionLoading(null);
    if (res.success && res.data) {
      setInvoice(res.data);
    } else {
      setError(res.error ?? "Aktion fehlgeschlagen.");
    }
  }

  async function doPatch(body: Record<string, unknown>, onSuccess?: () => void) {
    setError(null);
    const res = await fetch(`/api/invoices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());
    if (res.success && res.data) {
      setInvoice(res.data);
      onSuccess?.();
    } else {
      setError(res.error ?? "Fehler beim Speichern.");
    }
    return res.success;
  }

  // ── Snap edit ──────────────────────────────────────────────────────
  function openSnapEdit() {
    const s = invoice?.clientSnapshot;
    setSnapForm({
      companyName: s?.companyName ?? "",
      contactName: s?.contactName ?? "",
      street:      s?.street      ?? "",
      zip:         s?.zip         ?? "",
      city:        s?.city        ?? "",
      country:     s?.country     ?? "Deutschland",
    });
    setEditingSnap(true);
  }

  async function saveSnap(e: React.FormEvent) {
    e.preventDefault();
    setSnapSaving(true);
    await doPatch({ clientSnapshot: snapForm }, () => setEditingSnap(false));
    setSnapSaving(false);
  }

  // ── Número edit ────────────────────────────────────────────────────
  async function saveInvoiceNumber(e: React.FormEvent) {
    e.preventDefault();
    const num = numberInput.trim();
    if (!num) return;
    setNumberSaving(true);
    await doPatch({ invoiceNumber: num }, () => setEditingNumber(false));
    setNumberSaving(false);
  }

  // ── Items edit (Korrigieren) ───────────────────────────────────────
  function openItemsEdit() {
    if (!invoice) return;
    setItemsForm(invoice.items.map((it) => ({ ...it, lines: it.lines ?? [] })));
    setIssuedAtInput(toInputDate(invoice.issuedAt));
    setDueAtInput(toInputDate(invoice.dueAt));
    setServiceDateInput(invoice.serviceDate ?? "");
    setFooterTextInput(invoice.footerText ?? "");
    setEditingItems(true);
  }

  function updateItem(idx: number, field: keyof InvoiceItem, value: string | number) {
    setItemsForm((prev) => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it));
  }
  function removeItem(idx: number) {
    setItemsForm((prev) => prev.filter((_, i) => i !== idx));
  }
  function addItem() {
    setItemsForm((prev) => [...prev, { title: "", qty: 1, unitPrice: 0, lines: [] }]);
  }

  async function saveItems(e: React.FormEvent) {
    e.preventDefault();
    setItemsSaving(true);
    setError(null);
    const body: Record<string, unknown> = {
      items: itemsForm.map((it) => ({
        title:     it.title,
        qty:       Number(it.qty),
        unitPrice: Number(it.unitPrice),
        lines:     it.lines ?? [],
      })),
    };
    if (issuedAtInput)    body.issuedAt    = issuedAtInput;
    if (dueAtInput)       body.dueAt       = dueAtInput;
    if (serviceDateInput !== undefined) body.serviceDate = serviceDateInput;
    if (footerTextInput  !== undefined) body.footerText  = footerTextInput;

    await doPatch(body, () => setEditingItems(false));
    setItemsSaving(false);
  }

  // ── Payments edit ─────────────────────────────────────────────────
  function openPaymentsEdit() {
    if (!invoice) return;
    setPaymentsForm(
      (invoice.payments ?? []).map((p) => ({
        date:        toInputDate(p.date as unknown as string) || p.date,
        amount:      p.amount,
        description: p.description ?? "",
      }))
    );
    setNewPayment({
      date: new Date().toISOString().slice(0, 10),
      amount: 0,
      description: "",
    });
    setEditingPayments(true);
  }

  function removePayment(idx: number) {
    setPaymentsForm((prev) => prev.filter((_, i) => i !== idx));
  }

  function addNewPayment() {
    if (!newPayment.amount) return;
    setPaymentsForm((prev) => [...prev, { ...newPayment }]);
    setNewPayment({ date: new Date().toISOString().slice(0, 10), amount: 0, description: "" });
  }

  async function savePayments(e: React.FormEvent) {
    e.preventDefault();
    setPaymentsSaving(true);
    await doPatch({ payments: paymentsForm }, () => setEditingPayments(false));
    setPaymentsSaving(false);
  }

  // ── Status toggle (bezahlt ↔ offen) ──────────────────────────────
  async function togglePaid() {
    if (!invoice) return;
    const newStatus = invoice.status === "paid" ? "issued" : "paid";
    const label     = newStatus === "paid" ? "bezahlt" : "offen";
    if (!confirm(`Rechnung als ${label} markieren?`)) return;
    setActionLoading("toggle-paid");
    await doPatch({ status: newStatus });
    setActionLoading(null);
  }

  // ── Löschen ───────────────────────────────────────────────────────
  async function handleDeleteDraft() {
    if (!confirm("Entwurf löschen?")) return;
    setActionLoading("delete");
    setError(null);
    const res = await fetch(`/api/invoices/${id}`, { method: "DELETE" }).then((r) => r.json());
    setActionLoading(null);
    if (res.success) {
      router.push("/invoices");
    } else {
      setError(res.error ?? "Fehler beim Löschen.");
    }
  }

  async function handleStorno() {
    if (!confirm("Stornorechnung erstellen?")) return;
    setActionLoading("storno");
    setError(null);
    const res = await fetch(`/api/invoices/${id}/storno`, { method: "POST" }).then((r) => r.json());
    setActionLoading(null);
    if (res.success && res.data) {
      router.push(`/invoices/${res.data._id}`);
    } else {
      setError(res.error ?? "Fehler beim Stornieren.");
    }
  }

  async function handleHardDelete() {
    const num = invoice?.invoiceNumber ?? id;
    if (!confirm(
      `Rechnung ${num} permanent löschen?\n\nDiese Aktion kann NICHT rückgängig gemacht werden.\n` +
      `Die Rechnung wird vollständig aus der Datenbank entfernt.`
    )) return;
    setActionLoading("hard-delete");
    setError(null);
    const res = await fetch(`/api/invoices/${id}/hard-delete`, { method: "DELETE" }).then((r) => r.json());
    setActionLoading(null);
    if (res.success) {
      router.push("/invoices");
    } else {
      setError(res.error ?? "Fehler beim Löschen.");
    }
  }

  // ── Render ────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className={styles.wrap}>
        <div className={styles.pageLabel}>RECHNUNG – DETAILANSICHT</div>
        <div className={styles.layout}>
          <div className={styles.mainCard}>
            <div className={styles.skeleton} style={{ height: 400 }} />
          </div>
          <div className={styles.sideCol}>
            <div className={styles.skeleton} style={{ height: 180 }} />
            <div className={styles.skeleton} style={{ height: 200, marginTop: 12 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error && !invoice) {
    return (
      <div className={styles.wrap}>
        <div className={styles.pageLabel}>RECHNUNG – DETAILANSICHT</div>
        <div className={styles.errorBox}>{error}</div>
      </div>
    );
  }

  if (!invoice) return null;

  const cfg   = STATUS_CFG[invoice.status] ?? STATUS_CFG.draft;
  const snap  = invoice.clientSnapshot;
  const addrLine = snap
    ? [snap.street, `${snap.zip} ${snap.city}`, snap.country].filter(Boolean).join(" · ")
    : "";

  const timeline: { label: string; date: string; type: "done" | "active" | "pending" }[] = [
    { label: "Entwurf erstellt", date: fmtDateTime(invoice.createdAt), type: "done" },
  ];
  if (invoice.issuedAt) {
    timeline.push({ label: "Ausgestellt & gesperrt", date: fmtDateTime(invoice.issuedAt), type: "done" });
  }
  if (invoice.correctedAt) {
    timeline.push({ label: "Korrigiert", date: fmtDateTime(invoice.correctedAt), type: "done" });
  }
  if (invoice.paidAt) {
    timeline.push({ label: "Bezahlt", date: fmtDateTime(invoice.paidAt), type: "active" });
  }
  if (invoice.status === "canceled") {
    timeline.push({ label: "Storniert", date: fmtDateTime(invoice.updatedAt), type: "active" });
  }

  // Cálculo de pagos
  const payments    = invoice.payments ?? [];
  const paidTotal   = payments.reduce((s, p) => s + p.amount, 0);
  const openAmount  = Math.round((invoice.total - paidTotal) * 100) / 100;
  const isPaid      = invoice.status === "paid";
  const canDeleteHard = invoice.status !== "issued" && invoice.status !== "paid";

  return (
    <div className={styles.wrap}>
      <div className={styles.pageLabel}>RECHNUNG – DETAILANSICHT</div>
      <div className={styles.layout}>
        {/* ── Main card ── */}
        <div className={styles.mainCard}>

          {/* Invoice header */}
          <div className={styles.invHeader}>
            <div>
              <div className={styles.invLabel}>Rechnung</div>
              {editingNumber ? (
                <form onSubmit={saveInvoiceNumber} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                  <input
                    autoFocus
                    className={styles.snapInput}
                    style={{ fontSize: 20, fontWeight: 700, width: 160, padding: "4px 8px" }}
                    value={numberInput}
                    onChange={(e) => setNumberInput(e.target.value)}
                  />
                  <button type="submit" className={styles.btnSave} disabled={numberSaving} style={{ padding: "4px 12px" }}>
                    {numberSaving ? "…" : "OK"}
                  </button>
                  <button type="button" className={styles.btnCancel} onClick={() => setEditingNumber(false)} style={{ padding: "4px 10px" }}>
                    ✕
                  </button>
                </form>
              ) : (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div className={styles.invNumber}>{invoice.invoiceNumber}</div>
                  <button
                    className={styles.btnEditSnap}
                    onClick={() => { setNumberInput(invoice.invoiceNumber); setEditingNumber(true); }}
                    title="Rechnungsnummer bearbeiten"
                  >
                    ✎
                  </button>
                </div>
              )}
            </div>
            <div className={styles.invHeaderRight}>
              <span className={styles.statusBadge} style={{ color: cfg.color, background: cfg.bg }}>
                ● {cfg.label}
              </span>
              <a
                href={`/api/invoices/${id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className={styles.btnIcon}
              >
                📄 PDF
              </a>
              {(invoice.status === "issued" || invoice.status === "paid") && !invoice.stornoId && (
                <button
                  className={styles.btnStorno}
                  onClick={handleStorno}
                  disabled={actionLoading === "storno"}
                >
                  ↩ Storno
                </button>
              )}
            </div>
          </div>

          {/* Dates */}
          <div className={styles.datesRow}>
            <div className={styles.dateField}>
              <div className={styles.dateLabel}>RECHNUNGSDATUM</div>
              <div className={styles.dateValue}>{fmtDate(invoice.issuedAt)}</div>
            </div>
            {!isPaid && invoice.dueAt && (
              <div className={styles.dateField}>
                <div className={styles.dateLabel}>FÄLLIG BIS</div>
                <div className={styles.dateValue}>{fmtDate(invoice.dueAt)}</div>
              </div>
            )}
            {invoice.paidAt && (
              <div className={styles.dateField}>
                <div className={styles.dateLabel}>BEZAHLT AM</div>
                <div className={styles.dateValue} style={{ color: "#c8f04a" }}>{fmtDate(invoice.paidAt)}</div>
              </div>
            )}
            {invoice.serviceDate && (
              <div className={styles.dateField}>
                <div className={styles.dateLabel}>LEISTUNGSZEITRAUM</div>
                <div className={styles.dateValue}>{invoice.serviceDate}</div>
              </div>
            )}
            {invoice.correctedAt && (
              <div className={styles.dateField}>
                <div className={styles.dateLabel}>ZULETZT KORRIGIERT</div>
                <div className={styles.dateValue} style={{ color: "#f0952d" }}>
                  {fmtDate(invoice.correctedAt)}
                </div>
              </div>
            )}
          </div>

          {/* Client snapshot */}
          {snap && !editingSnap && (
            <div className={styles.recipientBox}>
              <div className={styles.recipientLabelRow}>
                <div className={styles.recipientLabel}>EMPFÄNGER</div>
                <button className={styles.btnEditSnap} onClick={openSnapEdit}>Bearbeiten</button>
              </div>
              <div className={styles.recipientName}>{snap.companyName || snap.contactName}</div>
              {addrLine && <div className={styles.recipientAddr}>{addrLine}</div>}
            </div>
          )}
          {!snap && clientName && !editingSnap && (
            <div className={styles.recipientBox}>
              <div className={styles.recipientLabelRow}>
                <div className={styles.recipientLabel}>KUNDE</div>
              </div>
              <div className={styles.recipientName}>{clientName}</div>
            </div>
          )}
          {editingSnap && (
            <form className={styles.snapForm} onSubmit={saveSnap}>
              <div className={styles.snapFormTitle}>Empfänger bearbeiten</div>
              <div className={styles.snapRow}>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>FIRMA</label>
                  <input className={styles.snapInput} value={snapForm.companyName} onChange={(e) => setSnapForm((f) => ({ ...f, companyName: e.target.value }))} placeholder="Firma GmbH" />
                </div>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>NAME</label>
                  <input className={styles.snapInput} value={snapForm.contactName} onChange={(e) => setSnapForm((f) => ({ ...f, contactName: e.target.value }))} placeholder="Max Mustermann" />
                </div>
              </div>
              <div className={styles.snapRow}>
                <div className={styles.snapField} style={{ flex: 2 }}>
                  <label className={styles.snapLabel}>STRASSE</label>
                  <input className={styles.snapInput} value={snapForm.street} onChange={(e) => setSnapForm((f) => ({ ...f, street: e.target.value }))} placeholder="Musterstraße 1" />
                </div>
                <div className={styles.snapField} style={{ flex: 1 }}>
                  <label className={styles.snapLabel}>PLZ</label>
                  <input className={styles.snapInput} value={snapForm.zip} onChange={(e) => setSnapForm((f) => ({ ...f, zip: e.target.value }))} placeholder="04109" />
                </div>
              </div>
              <div className={styles.snapRow}>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>STADT</label>
                  <input className={styles.snapInput} value={snapForm.city} onChange={(e) => setSnapForm((f) => ({ ...f, city: e.target.value }))} placeholder="Leipzig" />
                </div>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>LAND</label>
                  <input className={styles.snapInput} value={snapForm.country} onChange={(e) => setSnapForm((f) => ({ ...f, country: e.target.value }))} placeholder="Deutschland" />
                </div>
              </div>
              <div className={styles.snapActions}>
                <button type="button" className={styles.btnCancel} onClick={() => setEditingSnap(false)}>Abbrechen</button>
                <button type="submit" className={styles.btnSave} disabled={snapSaving}>{snapSaving ? "Speichern…" : "Speichern"}</button>
              </div>
            </form>
          )}

          {/* Items table */}
          {!editingItems ? (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <div />
                {invoice.status !== "draft" && invoice.status !== "canceled" && (
                  <button className={styles.btnEditSnap} onClick={openItemsEdit}>
                    ✎ Positionen korrigieren
                  </button>
                )}
              </div>
              <table className={styles.itemsTable}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>BEZEICHNUNG</th>
                    <th style={{ textAlign: "center" }}>MENGE</th>
                    <th style={{ textAlign: "right" }}>EINZELPREIS</th>
                    <th style={{ textAlign: "right" }}>BETRAG</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item, i) => {
                    const lineTotal = item.qty * item.unitPrice;
                    return (
                      <tr key={i}>
                        <td>{item.title}</td>
                        <td style={{ textAlign: "center" }}>{item.qty}</td>
                        <td style={{ textAlign: "right", color: item.unitPrice < 0 ? "#ef4444" : undefined }}>
                          {fmt(item.unitPrice)}
                        </td>
                        <td style={{ textAlign: "right", color: lineTotal < 0 ? "#ef4444" : undefined }}>
                          {fmt(lineTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          ) : (
            <form className={styles.snapForm} onSubmit={saveItems} style={{ marginTop: 8 }}>
              <div className={styles.snapFormTitle}>Positionen korrigieren</div>

              {/* Fechas y textos */}
              <div className={styles.snapRow} style={{ marginBottom: 12 }}>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>RECHNUNGSDATUM</label>
                  <input type="date" className={styles.snapInput} value={issuedAtInput}
                    onChange={(e) => setIssuedAtInput(e.target.value)} />
                </div>
                <div className={styles.snapField}>
                  <label className={styles.snapLabel}>FÄLLIG BIS</label>
                  <input type="date" className={styles.snapInput} value={dueAtInput}
                    onChange={(e) => setDueAtInput(e.target.value)} />
                </div>
              </div>
              <div className={styles.snapRow} style={{ marginBottom: 12 }}>
                <div className={styles.snapField} style={{ flex: 2 }}>
                  <label className={styles.snapLabel}>LEISTUNGSZEITRAUM</label>
                  <input type="text" className={styles.snapInput} value={serviceDateInput}
                    onChange={(e) => setServiceDateInput(e.target.value)}
                    placeholder="z. B. 17.12.2026 oder 01.12.2026 bis 17.12.2026" />
                </div>
              </div>
              <div className={styles.snapRow} style={{ marginBottom: 12 }}>
                <div className={styles.snapField} style={{ flex: 1 }}>
                  <label className={styles.snapLabel}>DANKESTEXT (FUSSNOTE)</label>
                  <input type="text" className={styles.snapInput} value={footerTextInput}
                    onChange={(e) => setFooterTextInput(e.target.value)}
                    placeholder="Herzlichen Dank für Ihr Vertrauen…" />
                </div>
              </div>

              {/* Items editor */}
              <table className={styles.itemsTable} style={{ marginBottom: 8 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>BEZEICHNUNG</th>
                    <th style={{ textAlign: "center", width: 64 }}>MENGE</th>
                    <th style={{ textAlign: "right", width: 120 }}>EINZELPREIS</th>
                    <th style={{ width: 32 }} />
                  </tr>
                </thead>
                <tbody>
                  {itemsForm.map((item, i) => (
                    <tr key={i}>
                      <td>
                        <input
                          className={styles.snapInput}
                          style={{ width: "100%" }}
                          value={item.title}
                          onChange={(e) => updateItem(i, "title", e.target.value)}
                          placeholder="Leistungsbeschreibung"
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          className={styles.snapInput}
                          style={{ width: 56, textAlign: "center" }}
                          value={item.qty}
                          onChange={(e) => updateItem(i, "qty", e.target.value)}
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step={0.01}
                          className={styles.snapInput}
                          style={{ width: 110, textAlign: "right" }}
                          value={item.unitPrice}
                          onChange={(e) => updateItem(i, "unitPrice", e.target.value)}
                          required
                        />
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <button
                          type="button"
                          className={styles.btnCancel}
                          style={{ padding: "2px 8px", fontSize: 13 }}
                          onClick={() => removeItem(i)}
                          title="Position entfernen"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <button type="button" className={styles.btnEditSnap} style={{ marginBottom: 12 }} onClick={addItem}>
                + Position hinzufügen
              </button>

              <div className={styles.snapActions}>
                <button type="button" className={styles.btnCancel} onClick={() => setEditingItems(false)}>Abbrechen</button>
                <button type="submit" className={styles.btnSave} disabled={itemsSaving || itemsForm.length === 0}>
                  {itemsSaving ? "Speichern…" : "Speichern"}
                </button>
              </div>
            </form>
          )}

          {/* Totals */}
          <div className={styles.totals}>
            <div className={styles.totalLine}>
              <span>Zwischensumme</span>
              <span>{fmt(invoice.subtotal)}</span>
            </div>
            {payments.length > 0 && (
              <>
                <div className={styles.totalLine} style={{ color: "#888", fontSize: 12 }}>
                  <span>Pagos registrados</span>
                  <span style={{ color: "#ef4444" }}>{fmt(-paidTotal)}</span>
                </div>
                <div className={styles.totalFinal}>
                  <span>Offener Betrag</span>
                  <span className={styles.totalFinalValue}>{fmt(openAmount)}</span>
                </div>
              </>
            )}
            {payments.length === 0 && (
              <div className={styles.totalFinal}>
                <span>Gesamtbetrag</span>
                <span className={styles.totalFinalValue}>{fmt(invoice.total)}</span>
              </div>
            )}
          </div>

          {/* §19 note */}
          <div className={styles.kleinNote}>
            {invoice.kleinunternehmerText || "Gemäß §19 UStG wird keine Umsatzsteuer berechnet."}
          </div>

          {/* ── Pagos registrados ── */}
          {!editingPayments ? (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#c8f04a", letterSpacing: 0.5 }}>
                  ZAHLUNGEN ERHALTEN
                </div>
                <button className={styles.btnEditSnap} onClick={openPaymentsEdit}>
                  ✎ Verwalten
                </button>
              </div>
              {payments.length === 0 ? (
                <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>Keine Zahlungen erfasst</div>
              ) : (
                <table className={styles.itemsTable}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: "left" }}>DATUM</th>
                      <th style={{ textAlign: "left" }}>BESCHREIBUNG</th>
                      <th style={{ textAlign: "right" }}>BETRAG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p, i) => (
                      <tr key={i}>
                        <td>{fmtDate(p.date)}</td>
                        <td>{p.description || "–"}</td>
                        <td style={{ textAlign: "right", color: "#c8f04a" }}>{fmt(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <form className={styles.snapForm} onSubmit={savePayments} style={{ marginTop: 16 }}>
              <div className={styles.snapFormTitle}>Zahlungen verwalten</div>

              {/* Existing payments */}
              {paymentsForm.map((p, i) => (
                <div key={i} className={styles.snapRow} style={{ marginBottom: 8, alignItems: "center" }}>
                  <div className={styles.snapField} style={{ flex: 1 }}>
                    <input type="date" className={styles.snapInput} value={p.date}
                      onChange={(e) => setPaymentsForm((pf) => pf.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} />
                  </div>
                  <div className={styles.snapField} style={{ flex: 2 }}>
                    <input type="text" className={styles.snapInput} value={p.description}
                      placeholder="Beschreibung (optional)"
                      onChange={(e) => setPaymentsForm((pf) => pf.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
                  </div>
                  <div className={styles.snapField} style={{ flex: 1 }}>
                    <input type="number" step={0.01} className={styles.snapInput} style={{ textAlign: "right" }}
                      value={p.amount}
                      onChange={(e) => setPaymentsForm((pf) => pf.map((x, j) => j === i ? { ...x, amount: parseFloat(e.target.value) || 0 } : x))} />
                  </div>
                  <button type="button" className={styles.btnCancel} style={{ padding: "4px 8px", marginLeft: 4 }}
                    onClick={() => removePayment(i)}>✕</button>
                </div>
              ))}

              {/* Add new payment */}
              <div style={{ fontSize: 11, color: "#888", marginBottom: 6, marginTop: 8 }}>NEUE ZAHLUNG</div>
              <div className={styles.snapRow} style={{ marginBottom: 8, alignItems: "flex-end" }}>
                <div className={styles.snapField} style={{ flex: 1 }}>
                  <label className={styles.snapLabel}>DATUM</label>
                  <input type="date" className={styles.snapInput} value={newPayment.date}
                    onChange={(e) => setNewPayment((p) => ({ ...p, date: e.target.value }))} />
                </div>
                <div className={styles.snapField} style={{ flex: 2 }}>
                  <label className={styles.snapLabel}>BESCHREIBUNG</label>
                  <input type="text" className={styles.snapInput} value={newPayment.description}
                    placeholder="z. B. Erste Hälfte, bezahlt am 15.09.2026"
                    onChange={(e) => setNewPayment((p) => ({ ...p, description: e.target.value }))} />
                </div>
                <div className={styles.snapField} style={{ flex: 1 }}>
                  <label className={styles.snapLabel}>BETRAG (€)</label>
                  <input type="number" step={0.01} className={styles.snapInput} style={{ textAlign: "right" }}
                    value={newPayment.amount || ""}
                    placeholder="0,00"
                    onChange={(e) => setNewPayment((p) => ({ ...p, amount: parseFloat(e.target.value) || 0 }))} />
                </div>
                <button type="button" className={styles.btnSave} style={{ padding: "4px 12px", marginLeft: 4 }}
                  onClick={addNewPayment}>
                  + Hinzufügen
                </button>
              </div>

              <div className={styles.snapActions}>
                <button type="button" className={styles.btnCancel} onClick={() => setEditingPayments(false)}>Abbrechen</button>
                <button type="submit" className={styles.btnSave} disabled={paymentsSaving}>
                  {paymentsSaving ? "Speichern…" : "Zahlungen speichern"}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* ── Side column ── */}
        <div className={styles.sideCol}>
          {/* Actions */}
          <div className={styles.sideCard}>
            <div className={styles.sideCardLabel}>AKTIONEN</div>
            {error && <div className={styles.formError}>{error}</div>}
            <a href={`/api/invoices/${id}/pdf`} target="_blank" rel="noreferrer" className={styles.actionBtn}>
              📄 PDF herunterladen
            </a>
            {invoice.status === "draft" && (
              <a href={`/invoices/new?draft=${id}`} className={styles.actionBtn}>
                ✎ Entwurf bearbeiten
              </a>
            )}
            {/* Bezahlt / Offen toggle */}
            {(invoice.status === "issued" || invoice.status === "paid") && (
              <button
                className={isPaid ? styles.actionBtn : styles.actionBtn}
                style={isPaid ? { color: "#f0952d" } : { color: "#c8f04a" }}
                onClick={togglePaid}
                disabled={actionLoading === "toggle-paid"}
              >
                {actionLoading === "toggle-paid"
                  ? "…"
                  : isPaid
                  ? "↩ Als offen markieren"
                  : "✓ Als bezahlt markieren"}
              </button>
            )}
            {(invoice.status === "issued" || invoice.status === "paid") && !invoice.stornoId && (
              <button
                className={styles.actionBtnDanger}
                onClick={handleStorno}
                disabled={actionLoading === "storno"}
              >
                {actionLoading === "storno" ? "…" : "↩ Stornorechnung erstellen"}
              </button>
            )}
            {invoice.status === "draft" && (
              <button
                className={styles.actionBtnDanger}
                onClick={handleDeleteDraft}
                disabled={actionLoading === "delete"}
              >
                {actionLoading === "delete" ? "…" : "🗑 Entwurf löschen"}
              </button>
            )}
            {canDeleteHard && (
              <button
                className={styles.actionBtnDanger}
                onClick={handleHardDelete}
                disabled={!!actionLoading}
                style={{ opacity: 0.7 }}
                title="Rechnung permanent aus der Datenbank löschen"
              >
                {actionLoading === "hard-delete" ? "…" : "✕ Rechnung löschen"}
              </button>
            )}
          </div>

          {/* Timeline */}
          <div className={styles.sideCard}>
            <div className={styles.sideCardLabel}>VERLAUF</div>
            <div className={styles.timeline}>
              {timeline.map((ev, i) => (
                <div key={i} className={styles.timelineItem}>
                  <div
                    className={styles.timelineDot}
                    style={
                      ev.type === "active"
                        ? { background: "transparent", border: "2px solid #0dd3b8" }
                        : { background: "#c8f04a", border: "none" }
                    }
                  />
                  <div>
                    <div
                      className={styles.timelineLabel}
                      style={{ color: ev.type === "active" ? "#0dd3b8" : "#e6e6e6" }}
                    >
                      {ev.label}
                    </div>
                    <div className={styles.timelineDate}>{ev.date}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
