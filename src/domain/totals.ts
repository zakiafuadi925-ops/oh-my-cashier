export interface OrderTotalInput {
  subtotal: number;
  discountAmount?: number;
  taxRate?: number;
  deliveryFee?: number;
}

export interface OrderTotals {
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  deliveryFee: number;
  total: number;
}

/** Calculates POS totals using the app's existing tax rounding rule. */
export function calculateOrderTotals({ subtotal, discountAmount = 0, taxRate = 0, deliveryFee = 0 }: OrderTotalInput): OrderTotals {
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = Math.round((taxableAmount * taxRate) / 100);
  return { discountAmount, taxableAmount, taxAmount, deliveryFee, total: taxableAmount + taxAmount + deliveryFee };
}

/** Splits whole rupiah evenly, assigning any remainder to the last person. */
export function splitAmountEvenly(total: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 1) return [];
  const baseAmount = Math.floor(total / count);
  const remainder = total - baseAmount * count;
  return Array.from({ length: count }, (_, index) => index === count - 1 ? baseAmount + remainder : baseAmount);
}
