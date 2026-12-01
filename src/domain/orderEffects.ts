import type { Order } from '../types';

export interface AppliedOrderEffects {
  inventory: boolean;
  payment: boolean;
  loyalty: boolean;
  shiftId?: string;
}

/** Older orders predate the persisted effect flags; infer their historical effects conservatively. */
export function getAppliedOrderEffects(order: Order): AppliedOrderEffects {
  if (order.appliedEffects) return order.appliedEffects;
  const wasCancelled = order.status === 'Dibatalkan';
  const inventory = !wasCancelled && order.status !== 'Draft';
  const paidSplitAmount = (order.splitPayments ?? [])
    .filter((payment) => payment.isPaid)
    .reduce((sum, payment) => sum + payment.amount, 0);
  const payment = !wasCancelled && (order.amountPaid > 0
    || (order.status === 'Selesai' && paidSplitAmount > 0));
  const loyalty = payment && Boolean(order.customer) && !order.isSplitBill;
  return { inventory, payment, loyalty };
}

export function claimOrderEffect(ledger: Set<string>, effect: string, orderId: string): boolean {
  const key = `${effect}:${orderId}`;
  if (ledger.has(key)) return false;
  ledger.add(key);
  return true;
}

export function getNewlyPaidSplitPayments(previousOrder: Order | undefined, updatedOrder: Order) {
  const previousPayments = previousOrder?.splitPayments ?? [];
  const legacyFinalSave = updatedOrder.status === 'Selesai'
    && previousOrder?.status !== 'Selesai';
  return (updatedOrder.splitPayments ?? []).filter((payment) => {
    if (!payment.isPaid || payment.recordedShiftId || payment.shiftRecorded) return false;
    const previous = previousPayments.find((entry) => entry.guestIndex === payment.guestIndex);
    return !previous?.isPaid || legacyFinalSave;
  });
}
