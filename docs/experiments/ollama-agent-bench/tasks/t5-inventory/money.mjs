// Prices are kept in integer cents.
export const toCents = (dollars) => Math.floor(dollars * 100);
export const fmt = (cents) => `$${(cents / 100).toFixed(2)}`;
