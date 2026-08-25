/**
 * "Sold out for today" — a temporary pause a seller can set with one tap and
 * never has to undo. Distinct from stock, which counts down and stays down.
 */
export function soldOutToday(
  product: { soldOutUntil?: Date | null },
  now = new Date(),
): boolean {
  const until = product.soldOutUntil;
  return !!until && until.getTime() > now.getTime();
}
