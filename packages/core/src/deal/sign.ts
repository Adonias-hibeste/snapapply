/**
 * Signing a shared deal (M5 step 9): the documents as signed, drawn signatures, and the
 * certificate that goes with a signed copy. Everything here is plain and deterministic: the same
 * version and add-ons always give the same HTML, so its SHA-256 can be checked later.
 */
import { escapeHtml } from "../mail.js";
import { check } from "./checker.js";
import type { Deal } from "./deal.js";
import { format, type Money } from "./money.js";
import type { DealDoc } from "./document.js";
import type { DealDocKind } from "./ops.js";
import { renderPacket, type Theme } from "./render.js";

/** What the signer agrees to, stored with each signature. */
export const CONSENT_TEXT =
  "I agree to sign electronically. I have read the documents above, and I intend my typed or drawn signature to be my signature on them.";

export const DOC_TITLES: Record<DealDocKind, string> = {
  budget: "Budget",
  timeline: "Timeline",
  contract: "Contract",
};

/** The deal with the client's add-on picks: only the picked optional items count. */
export function withAddons(deal: Deal, picked: readonly string[]): Deal {
  return {
    ...deal,
    items: deal.items.map((i) => (i.optional ? { ...i, selected: picked.includes(i.id) } : i)),
  };
}

/** What is due on signing (the deposit), worked out like every payment: exact to the cent. */
export function dueOnSigning(deal: Deal): Money {
  const { payments } = check(deal);
  const amount = payments
    .filter((_, i) => deal.schedule[i]?.due.kind === "on_signing")
    .reduce((sum, p) => sum + p.amount.amount, 0n);
  return { amount, currency: deal.currency };
}

/** The deposit due and the freelancer's payment instructions, for the client's signed-copy email. */
export function payLines(deal: Deal, freelancerName: string): string[] {
  const due = dueOnSigning(deal);
  if (due.amount <= 0n) return [];
  const how = deal.payment.instructions.trim();
  return [
    "",
    `The deposit of ${format(due)} is due now.`,
    ...(how
      ? ["How to pay:", ...how.split(/\r?\n/)]
      : [`${freelancerName} will tell you how to pay.`]),
  ];
}

/** The documents of a version as one page: what both parties sign. */
export function signedPacket(input: {
  deal: Deal;
  addons: readonly string[];
  documents: { kind: DealDocKind; content: DealDoc }[];
  theme: Theme;
  title: string;
}): string {
  const deal = withAddons(input.deal, input.addons);
  return renderPacket(
    input.documents.map((d) => ({ title: DOC_TITLES[d.kind], content: d.content })),
    { deal, result: check(deal) },
    input.theme,
    input.title,
  );
}

// ---- Drawn signatures: straight segments on a 600 by 200 box, as an SVG path. ----

export const PAD = { width: 600, height: 200 } as const;
/** The only form a stored drawing may take (the database checks the same). */
export const DRAWING = /^M[ML0-9 ]+$/;
const MAX_DRAWING = 20_000;

/** Strokes from a signature pad (points in pad units) as a compact path, or null if empty. */
export function strokesToPath(strokes: readonly (readonly [number, number])[][]): string | null {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
  const parts: string[] = [];
  for (const stroke of strokes) {
    const pts = stroke.map(([x, y]) => [clamp(x, PAD.width), clamp(y, PAD.height)] as const);
    // Drop points that land on the one before; a dot becomes a tiny line so it shows.
    const kept = pts.filter(
      (p, i) => i === 0 || p[0] !== pts[i - 1]?.[0] || p[1] !== pts[i - 1]?.[1],
    );
    const first = kept[0];
    if (!first) continue;
    if (kept.length === 1) kept.push([first[0] + 1, first[1]]);
    parts.push(
      `M ${String(first[0])} ${String(first[1])}`,
      ...kept.slice(1).map((p) => `L ${String(p[0])} ${String(p[1])}`),
    );
  }
  const path = parts.join(" ");
  return path && path.length <= MAX_DRAWING && DRAWING.test(path) ? path : null;
}

/** A stored drawing as an inline SVG; nothing but a checked path goes in. */
export function drawingSvg(path: string, ink = "#1a1a1a"): string {
  if (!DRAWING.test(path) || path.length > MAX_DRAWING) return "";
  return `<svg viewBox="0 0 ${String(PAD.width)} ${String(PAD.height)}" width="240" height="80" role="img" aria-label="Drawn signature"><path d="${path}" fill="none" stroke="${escapeHtml(ink)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// ---- The certificate sent with a signed copy. ----

export interface SignatureRecord {
  party: "client" | "freelancer";
  name: string;
  email: string;
  method: "typed" | "drawn";
  drawing: string | null;
  consent: string;
  signedAt: string;
  ip: string | null;
  userAgent: string | null;
  codeVerifiedAt: string | null;
}

export interface SignedRecord {
  title: string;
  version: number;
  sha256: string;
  frozenAt: string;
  completedAt: string | null;
  signatures: SignatureRecord[];
  codes: { email: string; sentAt: string; usedAt: string | null }[];
}

/** UTC, to the second, the same on every machine. */
export const utc = (iso: string) =>
  `${new Date(iso).toISOString().slice(0, 19).replace("T", " ")} UTC`;

const PARTY = { client: "Client", freelancer: "Freelancer" } as const;
const SCRIPT = `"Snell Roundhand","Segoe Script","Brush Script MT",cursive`;

/**
 * The signature certificate: who signed, how, when, from where, and the SHA-256 of the signed
 * documents file, so anyone can check that file was not changed.
 */
export function certificateHtml(r: SignedRecord): string {
  const h = escapeHtml;
  const sigs = r.signatures
    .map((s) => {
      const mark =
        s.method === "drawn" && s.drawing
          ? drawingSvg(s.drawing)
          : `<p class="typed">${h(s.name)}</p>`;
      const rows: [string, string][] = [
        ["Name", s.name],
        ["Email", s.email],
        ["Signed", utc(s.signedAt)],
        ["Method", s.method === "drawn" ? "Drawn" : "Typed"],
        [
          "Identity",
          s.codeVerifiedAt
            ? `Code sent to this email, entered ${utc(s.codeVerifiedAt)}`
            : "Signed in to their Applyvue account",
        ],
        ["IP address", s.ip ?? "Not recorded"],
        ["Browser", s.userAgent ?? "Not recorded"],
        ["Agreed to", s.consent],
      ];
      return `<section class="sig"><h2>${PARTY[s.party]}</h2>${mark}<table>${rows
        .map(([k, v]) => `<tr><th>${k}</th><td>${h(v)}</td></tr>`)
        .join("")}</table></section>`;
    })
    .join("");
  const events = [
    { at: r.frozenAt, text: `Version ${String(r.version)} frozen at the first signature` },
    ...r.codes.map((c) => ({
      at: c.sentAt,
      text: `Signing code sent to ${c.email}${c.usedAt ? `, used ${utc(c.usedAt)}` : ""}`,
    })),
    ...r.signatures.map((s) => ({
      at: s.signedAt,
      text: `Signed by ${s.name} (${PARTY[s.party].toLowerCase()})`,
    })),
    ...(r.completedAt ? [{ at: r.completedAt, text: "Signed by both" }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(`Signature certificate: ${r.title}`)}</title><style>
*{box-sizing:border-box}body{margin:0;color:#1a1a1a;background:#fff;font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.page{max-width:760px;margin:0 auto;padding:40px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:0 0 8px}
.muted{color:#666}.hash{font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;word-break:break-all;background:#f6f6f6;padding:8px;border-radius:4px}
table{width:100%;border-collapse:collapse;margin:8px 0}th{text-align:left;width:9rem;color:#666;font-weight:500;vertical-align:top;padding:4px 8px 4px 0}td{padding:4px 0;word-break:break-word}
.sig{border:1px solid #e2e2e2;border-radius:6px;padding:16px;margin:16px 0}.typed{font:28px/1.2 ${SCRIPT};margin:4px 0 8px}
ol{padding-left:1.2em}li{margin:2px 0}</style></head><body><main class="page">
<h1>Signature certificate</h1><p class="muted">${h(r.title)}, version ${String(r.version)}. ${r.completedAt ? `Signed by both on ${utc(r.completedAt)}.` : "Waiting for the other signature."}</p>
<h2>Signed documents</h2><p>The SHA-256 of the signed documents file (signed-documents.html) is:</p><p class="hash">${h(r.sha256)}</p>
<p class="muted">Any change to that file, even one character, gives a different value. Check it with <code>shasum -a 256 signed-documents.html</code>.</p>
${sigs}
<h2>Record</h2><ol>${events.map((e) => `<li>${h(utc(e.at))}: ${h(e.text)}</li>`).join("")}</ol>
<p class="muted">Made by Applyvue. This record is not legal advice.</p>
</main></body></html>`;
}
