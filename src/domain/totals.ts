export interface OrderTotalInput {
  subtotal: number;
  discountAmount?: number;
  taxRate?: number;
  serviceRate?: number;
  deliveryFee?: number;
}

export interface OrderTotals {
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  serviceCharge: number;
  deliveryFee: number;
  total: number;
}

/** Calculates totals; PPN and service are each rounded from subtotal after discount. */
export function calculateOrderTotals({ subtotal, discountAmount = 0, taxRate = 0, serviceRate = 0, deliveryFee = 0 }: OrderTotalInput): OrderTotals {
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const taxAmount = Math.round((taxableAmount * taxRate) / 100);
  const serviceCharge = Math.round((taxableAmount * serviceRate) / 100);
  return { discountAmount, taxableAmount, taxAmount, serviceCharge, deliveryFee, total: taxableAmount + taxAmount + serviceCharge + deliveryFee };
}

/** Splits whole rupiah evenly, assigning any remainder to the last person. */
export function splitAmountEvenly(total: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 1) return [];
  const baseAmount = Math.floor(total / count);
  const remainder = total - baseAmount * count;
  return Array.from({ length: count }, (_, index) => index === count - 1 ? baseAmount + remainder : baseAmount);
}
