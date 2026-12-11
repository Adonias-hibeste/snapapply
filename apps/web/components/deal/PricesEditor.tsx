"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { newBlockId } from "@applyvue/core/documents";
import type { CheckResult } from "@applyvue/core/deal/checker";
import type { Deal } from "@applyvue/core/deal/deal";
import {
  addItem,
  addPaymentStep,
  minorToInput,
  moveRow,
  parsePercent,
  parseQuantity,
  removeItem,
  removePaymentStep,
  updateItem,
  updatePaymentStep,
} from "@applyvue/core/deal/edits";
import { format, parseMajor } from "@applyvue/core/deal/money";
import { lineAmount } from "@applyvue/core/deal/pricing";
import { Card } from "@applyvue/ui/Card";
import { cx } from "@applyvue/ui/cx";
import { NumberCell, cell } from "./cells";

const showQty = (milli: number) => String(milli / 1000);
const showBp = (bp: number) => String(bp / 100);
const showMinor = (m: bigint) => minorToInput(m);
const parseMoney = (t: string) => {
  const v = parseMajor(t);
  return v !== null && v >= 0n ? v : null;
};

const iconButton =
  "grid size-7 place-items-center rounded-input text-muted hover:bg-surface-2 hover:text-text disabled:opacity-30";

/** The price table and payment schedule, edited where they are. Every change saves. */
export function PricesEditor({
  deal,
  result,
  apply,
}: {
  deal: Deal;
  result: CheckResult;
  apply: (change: (d: Deal) => Deal) => void;
}) {
  const t = result.totals;
  const money = (m: bigint) => format({ amount: m, currency: deal.currency });
  const flagged = new Set(result.issues.flatMap((i) => i.ids));

  return (
    <Card title="Prices and payments">
      <div className="flex flex-col gap-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-small">
            <thead>
              <tr className="text-left text-caption text-muted">
                <th className="px-2 py-1 font-medium">Item</th>
                <th className="w-20 px-2 py-1 text-right font-medium">Qty</th>
                <th className="w-28 px-2 py-1 text-right font-medium">Price</th>
                <th className="w-28 px-2 py-1 text-right font-medium">Amount</th>
                <th className="w-24 px-2 py-1 font-medium">Add-on</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {deal.items.map((item, i) => (
                <tr
                  key={item.id}
                  className={cx(
                    "border-t border-border",
                    item.optional && !item.selected && "text-muted",
                    flagged.has(item.id) && "bg-danger/5",
                  )}
                >
                  <td className="py-1">
                    <input
                      aria-label="Item name"
                      value={item.label}
                      maxLength={200}
                      onChange={(e) => {
                        apply((d) => updateItem(d, item.id, { label: e.target.value }));
                      }}
                      className={cell}
                    />
                  </td>
                  <td>
                    <NumberCell
                      label={`Quantity of ${item.label}`}
                      value={item.quantityMilli}
                      show={showQty}
                      parse={parseQuantity}
                      onChange={(q) => {
                        apply((d) => updateItem(d, item.id, { quantityMilli: q }));
                      }}
                    />
                  </td>
                  <td>
                    <NumberCell
                      label={`Price of ${item.label}`}
                      value={item.unitPrice}
                      show={showMinor}
                      parse={parseMoney}
                      onChange={(p) => {
                        apply((d) => updateItem(d, item.id, { unitPrice: p }));
                      }}
                    />
                  </td>
                  <td className="px-2 text-right tabular-nums">
                    {format(lineAmount(item, deal.currency))}
                  </td>
                  <td className="px-2">
                    <div className="flex flex-col gap-0.5 text-caption">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={item.optional}
                          onChange={(e) => {
                            apply((d) =>
                              updateItem(d, item.id, {
                                optional: e.target.checked,
                                selected: !e.target.checked,
                              }),
                            );
                          }}
                        />
                        Optional
                      </label>
                      {item.optional && (
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => {
                              apply((d) => updateItem(d, item.id, { selected: e.target.checked }));
                            }}
                          />
                          Included
                        </label>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        aria-label={`Move ${item.label} up`}
                        disabled={i === 0}
                        onClick={() => {
                          apply((d) => ({ ...d, items: moveRow(d.items, item.id, -1) }));
                        }}
                        className={iconButton}
                      >
                        <ArrowUp size={14} aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${item.label} down`}
                        disabled={i === deal.items.length - 1}
                        onClick={() => {
                          apply((d) => ({ ...d, items: moveRow(d.items, item.id, 1) }));
                        }}
                        className={iconButton}
                      >
                        <ArrowDown size={14} aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.label}`}
                        onClick={() => {
                          apply((d) => removeItem(d, item.id));
                        }}
                        className={cx(iconButton, "hover:text-danger")}
                      >
                        <Trash2 size={14} aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex gap-2">
            <AddButton
              label="Add item"
              onClick={() => {
                apply((d) => addItem(d, newBlockId));
              }}
            />
            <AddButton
              label="Add optional add-on"
              onClick={() => {
                apply((d) => addItem(d, newBlockId, true));
              }}
            />
          </div>
        </div>

        <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-small">
          <dt>Subtotal</dt>
          <dd className="text-right tabular-nums">{format(t.subtotal)}</dd>
          <dt className="flex items-center gap-2">
            Discount
            <select
              aria-label="Discount type"
              value={deal.discount?.kind ?? "none"}
              onChange={(e) => {
                const kind = e.target.value;
                apply((d) => ({
                  ...d,
                  discount:
                    kind === "percent"
                      ? { kind: "percent", bp: 1000 }
                      : kind === "amount"
                        ? { kind: "amount", amount: 0n }
                        : null,
                }));
              }}
              className="h-8 rounded-input border border-border bg-surface px-1.5 text-caption"
            >
              <option value="none">None</option>
              <option value="percent">Percent</option>
              <option value="amount">Amount</option>
            </select>
            {deal.discount?.kind === "percent" && (
              <span className="w-20">
                <NumberCell
                  label="Discount percent"
                  value={deal.discount.bp}
                  show={showBp}
                  parse={parsePercent}
                  suffix="%"
                  onChange={(bp) => {
                    apply((d) => ({ ...d, discount: { kind: "percent", bp } }));
                  }}
                />
              </span>
            )}
            {deal.discount?.kind === "amount" && (
              <span className="w-28">
                <NumberCell
                  label="Discount amount"
                  value={deal.discount.amount}
                  show={showMinor}
                  parse={parseMoney}
                  onChange={(amount) => {
                    apply((d) => ({ ...d, discount: { kind: "amount", amount } }));
                  }}
                />
              </span>
            )}
          </dt>
          <dd className="text-right tabular-nums">
            {t.discount.amount > 0n ? `−${format(t.discount)}` : "–"}
          </dd>
          <dt className="flex items-center gap-2">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={deal.tax !== null}
                onChange={(e) => {
                  apply((d) => ({
                    ...d,
                    tax: e.target.checked ? { label: "Tax", bp: 1500 } : null,
                  }));
                }}
              />
              Tax
            </label>
            {deal.tax && (
              <>
                <input
                  aria-label="Tax name"
                  value={deal.tax.label}
                  maxLength={60}
                  onChange={(e) => {
                    const label = e.target.value;
                    apply((d) => (d.tax ? { ...d, tax: { ...d.tax, label } } : d));
                  }}
                  className={cx(cell, "w-24")}
                />
                <span className="w-20">
                  <NumberCell
                    label="Tax percent"
                    value={deal.tax.bp}
                    show={showBp}
                    parse={parsePercent}
                    suffix="%"
                    onChange={(bp) => {
                      apply((d) => (d.tax ? { ...d, tax: { ...d.tax, bp } } : d));
                    }}
                  />
                </span>
              </>
            )}
          </dt>
          <dd className="text-right tabular-nums">{deal.tax ? format(t.tax) : "–"}</dd>
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold tabular-nums">{format(t.total)}</dd>
          <dt className="flex items-center gap-2">
            Deposit
            <span className="w-20">
              <NumberCell
                label="Deposit percent"
                value={deal.deposit?.kind === "percent" ? deal.deposit.bp : 0}
                show={showBp}
                parse={parsePercent}
                suffix="%"
                onChange={(bp) => {
                  apply((d) => ({ ...d, deposit: bp > 0 ? { kind: "percent", bp } : null }));
                }}
              />
            </span>
          </dt>
          <dd className="text-right tabular-nums">{money(t.deposit.amount)}</dd>
        </dl>

        <div className="border-t border-border pt-3">
          <h3 className="mb-1 text-small font-semibold">Payment schedule</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-small">
              <thead>
                <tr className="text-left text-caption text-muted">
                  <th className="px-2 py-1 font-medium">Payment</th>
                  <th className="w-56 px-2 py-1 font-medium">Due</th>
                  <th className="w-20 px-2 py-1 text-right font-medium">Share</th>
                  <th className="w-28 px-2 py-1 text-right font-medium">Amount</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {deal.schedule.map((p) => {
                  const due =
                    p.due.kind === "on_milestone"
                      ? `m:${p.due.milestoneId}`
                      : p.due.kind === "on_date"
                        ? "date"
                        : "signing";
                  return (
                    <tr
                      key={p.id}
                      className={cx("border-t border-border", flagged.has(p.id) && "bg-danger/5")}
                    >
                      <td className="py-1">
                        <input
                          aria-label="Payment name"
                          value={p.label}
                          maxLength={200}
                          onChange={(e) => {
                            apply((d) => updatePaymentStep(d, p.id, { label: e.target.value }));
                          }}
                          className={cell}
                        />
                      </td>
                      <td className="px-1">
                        <div className="flex gap-1">
                          <select
                            aria-label={`When ${p.label} is due`}
                            value={due}
                            onChange={(e) => {
                              const v = e.target.value;
                              apply((d) =>
                                updatePaymentStep(d, p.id, {
                                  due:
                                    v === "signing"
                                      ? { kind: "on_signing" }
                                      : v === "date"
                                        ? { kind: "on_date", date: d.startDate }
                                        : { kind: "on_milestone", milestoneId: v.slice(2) },
                                }),
                              );
                            }}
                            className="h-8 min-w-0 flex-1 rounded-input border border-border bg-surface px-1.5 text-caption"
                          >
                            <option value="signing">On signing</option>
                            {deal.milestones.map((m) => (
                              <option key={m.id} value={`m:${m.id}`}>
                                After {m.title || "milestone"}
                              </option>
                            ))}
                            {p.due.kind === "on_milestone" &&
                              !deal.milestones.some(
                                (m) => p.due.kind === "on_milestone" && m.id === p.due.milestoneId,
                              ) && <option value={due}>Removed milestone</option>}
                            <option value="date">On a date</option>
                          </select>
                          {p.due.kind === "on_date" && (
                            <input
                              type="date"
                              aria-label={`Date ${p.label} is due`}
                              value={p.due.date}
                              onChange={(e) => {
                                const date = e.target.value;
                                if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                                  apply((d) =>
                                    updatePaymentStep(d, p.id, { due: { kind: "on_date", date } }),
                                  );
                                }
                              }}
                              className="h-8 rounded-input border border-border bg-surface px-1.5 text-caption"
                            />
                          )}
                        </div>
                      </td>
                      <td>
                        <NumberCell
                          label={`Share of ${p.label}`}
                          value={p.bp}
                          show={showBp}
                          parse={parsePercent}
                          suffix="%"
                          onChange={(bp) => {
                            apply((d) => updatePaymentStep(d, p.id, { bp }));
                          }}
                        />
                      </td>
                      <td className="px-2 text-right tabular-nums">
                        {format(
                          result.payments.find((x) => x.id === p.id)?.amount ?? {
                            amount: 0n,
                            currency: deal.currency,
                          },
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          aria-label={`Remove ${p.label}`}
                          onClick={() => {
                            apply((d) => removePaymentStep(d, p.id));
                          }}
                          className={cx(iconButton, "hover:text-danger")}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2">
            <AddButton
              label="Add payment"
              onClick={() => {
                apply((d) => addPaymentStep(d, newBlockId));
              }}
            />
          </div>
        </div>

        <label className="flex flex-col gap-1 text-small">
          <span className="font-semibold">How the client pays</span>
          <span className="text-caption text-muted">
            Bank details or a payment link. The client sees this with the deposit due, and it goes
            in their signed copy email. It is never sent to the AI.
          </span>
          <textarea
            value={deal.payment.instructions}
            maxLength={1500}
            rows={3}
            placeholder="For example: bank transfer to the account on the invoice, or pay at your payment link."
            onChange={(e) => {
              const instructions = e.target.value;
              apply((d) => ({ ...d, payment: { instructions } }));
            }}
            className="rounded-input border border-border bg-surface px-2 py-1.5 text-body"
          />
        </label>
      </div>
    </Card>
  );
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-input px-2 text-small font-medium text-accent hover:bg-surface-2"
    >
      <Plus size={14} aria-hidden />
      {label}
    </button>
  );
}
