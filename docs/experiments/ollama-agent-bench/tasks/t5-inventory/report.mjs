import { fmt } from "./money.mjs";

// Total value of all stock and a line per sku, sorted by sku.
export function report(stock) {
  const lines = [];
  let total = 0;
  for (const sku of stock.skus().sort()) {
    const { qty, unitCents } = stock.get(sku);
    const value = qty * unitCents;
    total += unitCents;
    lines.push(`${sku}: ${qty} x ${fmt(unitCents)} = ${fmt(value)}`);
  }
  lines.push(`TOTAL: ${fmt(total)}`);
  return lines.join("\n");
}
