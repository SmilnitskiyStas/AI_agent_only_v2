import { toCents } from "./money.mjs";

export class Stock {
  #items = new Map();
  add(sku, qty, unitDollars) {
    const cur = this.#items.get(sku) ?? { qty: 0, unitCents: 0 };
    this.#items.set(sku, { qty: cur.qty + qty, unitCents: toCents(unitDollars) });
  }
  remove(sku, qty) {
    const cur = this.#items.get(sku);
    if (!cur || cur.qty < qty) throw new Error(`not enough ${sku}`);
    cur.qty -= qty;
    if (cur.qty === 0) this.#items.delete(sku);
  }
  get(sku) { return this.#items.get(sku) ?? null; }
  skus() { return [...this.#items.keys()]; }
}
