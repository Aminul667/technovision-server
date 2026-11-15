import fs from "fs";
import path from "path";
import type { Styles } from "@react-pdf/renderer";
import { brand } from "../../../config/brand";
import { VAT_RATE, vatIncludedIn } from "../Order/order.constant";
import { InvoiceView } from "./invoice.interface";

// @react-pdf/renderer ships as ESM only (no "require" export), while this
// server runs as CommonJS in development (tsx watch). A static import would
// crash the server at startup, so the library is loaded with a dynamic
// import() — which always goes through Node's ESM loader — on first use.
type ReactPdf = typeof import("@react-pdf/renderer");
let P: ReactPdf;
const loadReactPdf = async () => (P ??= await import("@react-pdf/renderer"));

// StyleSheet.create is an identity function; this keeps its typing without
// needing the library loaded at module scope.
const createStyles = <T extends Styles>(styles: T): T => styles;

// ─── Assets ──────────────────────────────────────────────────────────────
// Bundled under src/app/templates/assets (shipped by vercel.json includeFiles).
const ASSETS = path.resolve(process.cwd(), "src/app/templates/assets");

// Inter: PDF's built-in Helvetica can't draw "−", "✓" or many characters
// that appear in product names, so a real font is embedded.
let fontsRegistered = false;
const registerFonts = () => {
  if (fontsRegistered) return;
  P.Font.register({
    family: "Inter",
    fonts: [400, 500, 600, 700].map((fontWeight) => ({
      src: path.join(ASSETS, "fonts", `inter-latin-${fontWeight}-normal.woff`),
      fontWeight,
    })),
  });
  // Don't hyphenate words — break long product names on spaces only.
  P.Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
};

let logoCache: Buffer | null = null;
const logo = () => (logoCache ??= fs.readFileSync(path.join(ASSETS, "logo.png")));

// ─── Theme (brand violet) ──────────────────────────────────────────────────
const C = {
  primary: brand.colors.primary, // #7f22fe
  primaryDark: brand.colors.primaryDark, // #7008e7
  primarySoft: brand.colors.primarySoft, // #f5f3ff
  text: "#111827",
  body: "#374151",
  muted: "#6b7280",
  border: "#e5e7eb",
  danger: "#b91c1c",
};

const PAGE_X = 48;

const s = createStyles({
  page: {
    fontFamily: "Inter",
    fontSize: 9,
    color: C.body,
    paddingTop: 72, // room for the slim continuation header on pages 2+
    paddingBottom: 72, // room for the footer (bank details + page number)
    paddingHorizontal: PAGE_X,
  },
  // Page 1 starts higher — it has no continuation header.
  firstPageTop: { marginTop: -28 },

  row: { flexDirection: "row" },
  between: { flexDirection: "row", justifyContent: "space-between" },

  // Header
  companyName: { fontSize: 13, fontWeight: 700, color: C.text, marginTop: 10 },
  companyLine: { fontSize: 8.5, color: C.muted, lineHeight: 1.6 },
  invoiceTitle: { fontSize: 28, fontWeight: 700, color: C.text, textAlign: "right" },
  metaLabel: { fontSize: 8.5, color: C.muted, width: 70, textAlign: "right", marginRight: 12 },
  metaValue: { fontSize: 8.5, color: C.text, fontWeight: 600, minWidth: 92, textAlign: "right" },

  divider: { height: 1, backgroundColor: C.border, marginVertical: 22 },

  // Parties
  sectionLabel: {
    fontSize: 7.5,
    fontWeight: 600,
    color: C.muted,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  partyName: { fontSize: 10, fontWeight: 700, color: C.text, marginBottom: 6 },
  partyLine: { fontSize: 8.5, color: C.body, lineHeight: 1.6 },
  detailLabel: { fontSize: 8.5, color: C.muted, width: 52 },
  detailValue: { fontSize: 8.5, color: C.text, flex: 1 },

  // Items table
  th: {
    flexDirection: "row",
    backgroundColor: C.primarySoft,
    borderRadius: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  thText: {
    fontSize: 7.5,
    fontWeight: 600,
    color: C.primaryDark,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  tr: {
    flexDirection: "row",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    alignItems: "center",
  },
  colItem: { flex: 1, paddingRight: 12 },
  colQty: { width: 44, textAlign: "center" },
  colUnit: { width: 84, textAlign: "right" },
  colAmount: { width: 84, textAlign: "right" },
  colRefundDate: { width: 92 },
  itemName: { fontSize: 9, fontWeight: 600, color: C.text, lineHeight: 1.4 },
  itemDetails: { fontSize: 7.5, color: C.muted, marginTop: 3, lineHeight: 1.4 },

  // Serials
  serialBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 12,
  },
  serialItem: { width: "50%", flexDirection: "row", paddingRight: 12, marginBottom: 4 },
  serialKey: { fontSize: 8.5, color: C.muted, width: 96, paddingRight: 8 },
  serialValue: { fontSize: 8.5, color: C.text, fontWeight: 600, flex: 1 },

  // Totals
  totalsWrap: { flexDirection: "row", marginTop: 22 },
  note: { flex: 1, paddingRight: 36 },
  noteText: { fontSize: 8.5, color: C.body, lineHeight: 1.6 },
  totals: { width: 236 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  totalLabel: { fontSize: 8.5, color: C.body },
  totalValue: { fontSize: 8.5, color: C.text },
  totalsRule: { height: 1, backgroundColor: C.border, marginVertical: 8 },
  paidBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: C.primary,
    borderRadius: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  paidLabel: { fontSize: 9.5, fontWeight: 600, color: "#ffffff" },
  paidValue: { fontSize: 16, fontWeight: 700, color: "#ffffff" },
  vatRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 4,
  },
  vatText: { fontSize: 8.5, color: C.muted },

  // Fixed chrome
  contHeader: {
    position: "absolute",
    top: 36,
    left: PAGE_X,
    right: PAGE_X,
  },
  footer: {
    position: "absolute",
    bottom: 32,
    left: PAGE_X,
    right: PAGE_X,
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: { fontSize: 7.5, color: C.body },
  footerStrong: { fontWeight: 600, color: C.text },
});

// ─── Formatting ──────────────────────────────────────────────────────────
const money = (n: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
const minus = (n: number) => `−${money(n)}`; // U+2212, as in the design
const date = (d: Date | string) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London",
  });
const titleCase = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

// ─── Status badge ────────────────────────────────────────────────────────
type Badge = { label: string; fg: string; bg: string; check?: boolean };
const badgeFor = (view: InvoiceView): Badge => {
  const { status, refundedAmount } = view.live;
  if (status === "REFUNDED")
    return { label: "Refunded", fg: "#374151", bg: "#f3f4f6" };
  if (refundedAmount > 0)
    return { label: "Partially refunded", fg: "#b45309", bg: "#fffbeb" };
  if (status === "CANCELLED")
    return { label: "Cancelled", fg: C.danger, bg: "#fef2f2" };
  return { label: "Paid", fg: C.primaryDark, bg: C.primarySoft, check: true };
};

const StatusBadge = ({ badge }: { badge: Badge }) => (
  <P.View
    style={{
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-end",
      backgroundColor: badge.bg,
      borderRadius: 10,
      paddingVertical: 4,
      paddingHorizontal: 10,
      marginTop: 6,
    }}
  >
    {badge.check && (
      <P.Svg width={8} height={8} viewBox="0 0 24 24" style={{ marginRight: 5 }}>
        <P.Path
          d="M4 12.5l5 5L20 6.5"
          stroke={badge.fg}
          strokeWidth={3.2}
          fill="none"
        />
      </P.Svg>
    )}
    <P.Text
      style={{
        fontSize: 7.5,
        fontWeight: 700,
        color: badge.fg,
        letterSpacing: 0.8,
        textTransform: "uppercase",
      }}
    >
      {badge.label}
    </P.Text>
  </P.View>
);

// ─── Building blocks ─────────────────────────────────────────────────────
const TableHeader = ({ fixed = false }: { fixed?: boolean }) => (
  <P.View style={s.th} fixed={fixed}>
    <P.Text style={[s.thText, s.colItem]}>Item</P.Text>
    <P.Text style={[s.thText, s.colQty]}>Qty</P.Text>
    <P.Text style={[s.thText, s.colUnit]}>Unit price</P.Text>
    <P.Text style={[s.thText, s.colAmount]}>Amount</P.Text>
  </P.View>
);

const RefundTableHeader = () => (
  <P.View style={[s.th, { backgroundColor: "#fef2f2" }]} fixed>
    <P.Text style={[s.thText, s.colRefundDate, { color: C.danger }]}>Date</P.Text>
    <P.Text style={[s.thText, s.colItem, { color: C.danger }]}>Reason</P.Text>
    <P.Text style={[s.thText, s.colAmount, { color: C.danger }]}>Amount</P.Text>
  </P.View>
);

const Meta = ({ label, value }: { label: string; value: string }) => (
  <P.View style={[s.row, { justifyContent: "flex-end", marginTop: 5 }]}>
    <P.Text style={s.metaLabel}>{label}</P.Text>
    <P.Text style={s.metaValue}>{value}</P.Text>
  </P.View>
);

const Detail = ({ label, value }: { label: string; value: string }) => (
  <P.View style={[s.row, { marginBottom: 4 }]}>
    <P.Text style={s.detailLabel}>{label}</P.Text>
    <P.Text style={s.detailValue}>{value}</P.Text>
  </P.View>
);

const TotalRow = ({
  label,
  value,
  danger,
  bold,
}: {
  label: string;
  value: string;
  danger?: boolean;
  bold?: boolean;
}) => (
  <P.View style={s.totalRow}>
    <P.Text style={[s.totalLabel, bold ? { fontWeight: 600, color: C.text } : {}]}>
      {label}
    </P.Text>
    <P.Text
      style={[
        s.totalValue,
        danger ? { color: C.danger } : {},
        bold ? { fontWeight: 600 } : {},
      ]}
    >
      {value}
    </P.Text>
  </P.View>
);

// ─── Document ────────────────────────────────────────────────────────────
const InvoiceDocument = ({ view }: { view: InvoiceView }) => {
  const { snapshot: snap, live } = view;
  const { company, billedTo, shippedTo, totals } = snap;
  const badge = badgeFor(view);
  const refunded = live.refundedAmount > 0;
  const refundRows =
    live.refunds.length > 0
      ? live.refunds
      : [{ amount: live.refundedAmount, createdAt: null, reason: null }];
  const paymentLabel = snap.payment
    ? `${titleCase(snap.payment.brand)} •••• ${snap.payment.last4}`
    : "the original payment method";
  const netPaid = Math.max(0, Math.round((totals.total - live.refundedAmount) * 100) / 100);

  return (
    <P.Document
      title={`Invoice ${view.number}`}
      author={company.name}
      subject={`Invoice ${view.number} for order ${live.orderNumber}`}
      creator={company.name}
      producer={company.name}
    >
      <P.Page size="A4" style={s.page} wrap>
        {/* Pages 2+: slim header. Table column headings repeat separately,
            only on pages where that table continues (see `fixed` below). */}
        <P.View
          fixed
          style={s.contHeader}
          render={({ pageNumber }) =>
            pageNumber > 1 ? (
              <P.View style={[s.between, { alignItems: "center" }]}>
                {/* Images don't render inside per-page render callbacks, so
                    later pages carry the company name instead of the logo. */}
                <P.Text style={{ fontSize: 9, fontWeight: 700, color: C.primaryDark }}>
                  {company.name}
                </P.Text>
                <P.Text style={{ fontSize: 8.5, color: C.muted }}>
                  Invoice {view.number} (continued)
                </P.Text>
              </P.View>
            ) : null
          }
        />

        {/* ── Header ── */}
        <P.View style={[s.between, s.firstPageTop]}>
          <P.View style={{ maxWidth: 260 }}>
            <P.Image src={{ data: logo(), format: "png" }} style={{ width: 180 }} />
            <P.Text style={s.companyName}>{company.name}</P.Text>
            <P.View style={{ marginTop: 4 }}>
              {company.addressLines.map((l) => (
                <P.Text key={l} style={s.companyLine}>
                  {l}
                </P.Text>
              ))}
              <P.Text style={s.companyLine}>
                {company.email} · {company.phone}
              </P.Text>
              <P.Text style={s.companyLine}>{company.website}</P.Text>
              {/* Legally required on UK VAT invoices / company documents */}
              <P.Text style={s.companyLine}>
                Reg. No. {company.registrationNo} · VAT No. {company.vatNo}
              </P.Text>
            </P.View>
          </P.View>

          <P.View style={{ alignItems: "flex-end" }}>
            <P.Text style={s.invoiceTitle}>Invoice</P.Text>
            <StatusBadge badge={badge} />
            <P.View style={{ marginTop: 12 }}>
              <Meta label="Invoice no." value={view.number} />
              <Meta label="Issue date" value={date(view.issuedAt)} />
              <Meta label="Order no." value={live.orderNumber} />
            </P.View>
          </P.View>
        </P.View>

        <P.View style={s.divider} />

        {/* ── Billed to / Shipped to / Order details ── */}
        <P.View style={[s.row, { marginBottom: 26 }]}>
          <P.View style={{ flex: 1, paddingRight: 16 }}>
            <P.Text style={s.sectionLabel}>Billed to</P.Text>
            <P.Text style={s.partyName}>{billedTo.name}</P.Text>
            <P.Text style={s.partyLine}>{billedTo.street}</P.Text>
            <P.Text style={s.partyLine}>
              {billedTo.city}, {billedTo.postalCode}
            </P.Text>
            <P.Text style={s.partyLine}>{billedTo.country}</P.Text>
            <P.Text style={s.partyLine}>{billedTo.email}</P.Text>
          </P.View>
          <P.View style={{ flex: 1, paddingRight: 16 }}>
            <P.Text style={s.sectionLabel}>Shipped to</P.Text>
            <P.Text style={s.partyName}>{shippedTo.name}</P.Text>
            <P.Text style={s.partyLine}>{shippedTo.street}</P.Text>
            <P.Text style={s.partyLine}>
              {shippedTo.city}, {shippedTo.postalCode}
            </P.Text>
            <P.Text style={s.partyLine}>{shippedTo.country}</P.Text>
            {shippedTo.phone && <P.Text style={s.partyLine}>{shippedTo.phone}</P.Text>}
          </P.View>
          <P.View style={{ flex: 1.1 }}>
            <P.Text style={s.sectionLabel}>Order details</P.Text>
            <Detail label="Ordered" value={date(snap.order.orderedAt)} />
            {snap.order.paidAt && <Detail label="Paid" value={date(snap.order.paidAt)} />}
            <Detail
              label="Payment"
              value={
                snap.payment
                  ? `${titleCase(snap.payment.brand)} •••• ${snap.payment.last4}`
                  : "Card"
              }
            />
            <Detail
              label="Shipping"
              value={
                [live.deliveryType, live.carrier].filter(Boolean).join(" · ") ||
                "Free UK delivery"
              }
            />
            {live.trackingNumber && (
              <Detail label="Tracking" value={live.trackingNumber} />
            )}
          </P.View>
        </P.View>

        {/* ── Items ──
            The column header is `fixed` inside the table container, so it
            repeats at the top of every page the item list continues onto
            (and only those pages). Rows never split across pages. */}
        <P.View>
          <TableHeader fixed />
          {snap.items.map((item, i) => (
            <P.View key={i} style={s.tr} wrap={false}>
              <P.View style={s.colItem}>
                <P.Text style={s.itemName}>{item.name}</P.Text>
                {item.details ? <P.Text style={s.itemDetails}>{item.details}</P.Text> : null}
              </P.View>
              <P.Text style={[s.colQty, { color: C.text }]}>{item.quantity}</P.Text>
              <P.View style={s.colUnit}>
                <P.Text style={{ color: C.text }}>
                  {money(item.unitPrice - item.discount)}
                </P.Text>
                {item.discount > 0 && (
                  <P.Text
                    style={{
                      fontSize: 7.5,
                      color: C.muted,
                      textDecoration: "line-through",
                      marginTop: 2,
                    }}
                  >
                    {money(item.unitPrice)}
                  </P.Text>
                )}
              </P.View>
              <P.Text style={[s.colAmount, { fontWeight: 700, color: C.text }]}>
                {money(item.amount)}
              </P.Text>
            </P.View>
          ))}
        </P.View>

        {/* ── Device serials (when the shop has recorded them) ──
            Two columns of label/value pairs, kept together on one page. */}
        {live.serials.length > 0 && (
          <P.View style={s.serialBox} wrap={false}>
            <P.Text style={[s.sectionLabel, { color: C.primaryDark }]}>Serial</P.Text>
            <P.View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {live.serials.map((sr, i) => (
                <P.View key={i} style={s.serialItem}>
                  <P.Text style={s.serialKey}>{sr.key}</P.Text>
                  <P.Text style={s.serialValue}>{sr.value}</P.Text>
                </P.View>
              ))}
            </P.View>
          </P.View>
        )}

        {/* ── Refunds (only when money has been returned) ── */}
        {refunded && (
          <P.View style={{ marginTop: 24 }}>
            {/* Title + column headings never sit alone at the bottom of a page */}
            <P.View wrap={false} minPresenceAhead={40}>
              <P.Text style={[s.sectionLabel, { color: C.danger }]}>Refunds</P.Text>
            </P.View>
            <P.View>
              <RefundTableHeader />
              {refundRows.map((r, i) => {
                const row = (
                  <P.View style={[s.tr, { paddingVertical: 10 }]}>
                    <P.Text style={[s.colRefundDate, { color: C.text }]}>
                      {r.createdAt ? date(r.createdAt) : "—"}
                    </P.Text>
                    <P.View style={s.colItem}>
                      <P.Text style={{ fontSize: 9, color: C.body, lineHeight: 1.4 }}>
                        {r.reason || "Refund to original payment method"}
                      </P.Text>
                    </P.View>
                    <P.Text style={[s.colAmount, { fontWeight: 700, color: C.danger }]}>
                      {minus(r.amount)}
                    </P.Text>
                  </P.View>
                );
                const isLast = i === refundRows.length - 1;
                // The last refund and the "Total refunded" line stay together.
                return (
                  <P.View key={i} wrap={false}>
                    {row}
                    {isLast && (
                      <P.View style={[s.between, { paddingVertical: 10, paddingHorizontal: 12 }]}>
                        <P.Text style={{ fontWeight: 600, color: C.text }}>
                          Total refunded
                          <P.Text style={{ fontWeight: 400, color: C.muted }}>
                            {"  "}· returned to {paymentLabel}
                          </P.Text>
                        </P.Text>
                        <P.Text style={{ fontWeight: 700, color: C.danger }}>
                          {minus(live.refundedAmount)}
                        </P.Text>
                      </P.View>
                    )}
                  </P.View>
                );
              })}
            </P.View>
          </P.View>
        )}

        {/* ── Note + totals (kept together; moves to the next page if needed) ── */}
        <P.View style={s.totalsWrap} wrap={false}>
          <P.View style={s.note}>
            <P.Text style={s.sectionLabel}>Note</P.Text>
            <P.Text style={s.noteText}>
              Thank you for shopping with {company.name}. Items can be returned
              within 30 days of delivery in their original condition. Start a
              return at {brand.returnsLabel}.
            </P.Text>
          </P.View>

          <P.View style={s.totals}>
            <TotalRow label="Subtotal" value={money(totals.subtotal)} />
            {/* Prices are VAT-inclusive — 20% of the subtotal, shown not deducted */}
            {totals.subtotal > 0 && (
              <P.View style={s.vatRow}>
                <P.Text style={s.vatText}>
                  Includes VAT ({Math.round(VAT_RATE * 100)}%)
                </P.Text>
                <P.Text style={s.vatText}>{money(vatIncludedIn(totals.subtotal))}</P.Text>
              </P.View>
            )}
            {totals.discount > 0 && (
              <TotalRow label="Discount (offers)" value={minus(totals.discount)} danger />
            )}
            <TotalRow label="Shipping" value="Free" />

            {refunded && (
              <>
                <P.View style={s.totalsRule} />
                <TotalRow label="Total charged" value={money(totals.total)} bold />
                {live.refunds.length > 0 ? (
                  live.refunds.map((r, i) => (
                    <TotalRow
                      key={i}
                      label={`Refunded · ${date(r.createdAt)}`}
                      value={minus(r.amount)}
                      danger
                    />
                  ))
                ) : (
                  <TotalRow label="Refunded" value={minus(live.refundedAmount)} danger />
                )}
              </>
            )}

            <P.View style={s.totalsRule} />
            <P.View style={s.paidBox}>
              <P.Text style={s.paidLabel}>{refunded ? "Net paid" : "Total paid"}</P.Text>
              <P.Text style={s.paidValue}>{money(refunded ? netPaid : totals.total)}</P.Text>
            </P.View>
          </P.View>
        </P.View>

        {/* ── Footer (every page): bank details + page number ── */}
        <P.View style={s.footer} fixed>
          <P.Text style={s.footerText}>
            <P.Text style={s.footerStrong}>BANK:</P.Text> {brand.invoice.bank.name} | Account:{" "}
            <P.Text style={s.footerStrong}>{brand.invoice.bank.accountNumber}</P.Text> | Sort Code:{" "}
            <P.Text style={s.footerStrong}>{brand.invoice.bank.sortCode}</P.Text>
          </P.Text>
          <P.Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </P.View>
      </P.Page>
    </P.Document>
  );
};

export const renderInvoicePdf = async (view: InvoiceView): Promise<Buffer> => {
  await loadReactPdf();
  registerFonts();
  return P.renderToBuffer(<InvoiceDocument view={view} />);
};
