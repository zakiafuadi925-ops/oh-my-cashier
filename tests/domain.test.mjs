import assert from 'node:assert/strict';
import test from 'node:test';

import { recordCompletedEqualSplit, recordCustomerOrder, recordEqualSplitPayments, recordOrderPayment, reverseCustomerOrder, reverseOrderPayment } from '../src/domain/finance.ts';
import { applyOrderInventory } from '../src/domain/stock.ts';
import { allocateSplitDiscount, calculateOrderTotals, splitAmountEvenly } from '../src/domain/totals.ts';
import {
  applySubBillPayment,
  cancelOrderAndReopenParent,
  isRevenueOrder,
  mergeActiveTableOrders,
  moveActiveTableOrder,
  toggleKitchenItem,
  updateKitchenStatus,
  updateOrderStatus,
} from '../src/domain/orders.ts';
import { claimOrderEffect, getAppliedOrderEffects, getNewlyPaidSplitPayments } from '../src/domain/orderEffects.ts';

const shift = {
  id: 'shift-1',
  cashierName: 'Kasir',
  startTime: '2026-01-01T08:00:00.000Z',
  initialCash: 100000,
  cashSales: 20000,
  nonCashSales: 30000,
  cashIn: 0,
  cashOut: 0,
  expectedCash: 120000,
  status: 'Open',
  entries: [],
};

const order = (overrides = {}) => ({
  id: 'order-1',
  orderNumber: '#0001',
  createdAt: '2026-01-01T09:00:00.000Z',
  items: [],
  subtotal: 0,
  discountPercent: 0,
  discountNominal: 0,
  taxPercent: 0,
  taxAmount: 0,
  serviceCharge: 0,
  total: 0,
  totalCost: 0,
  grossProfit: 0,
  paymentMethod: 'Tunai',
  amountPaid: 0,
  changeAmount: 0,
  orderType: 'Dine In',
  cashierName: 'Kasir',
  status: 'Selesai',
  ...overrides,
});

test('deducts product and recipe stock; clamps stock at zero', () => {
  const product = { id: 'p1', stock: 5 };
  const ingredient = { id: 'i1', stock: 1 };
  const soldOrder = order({
    items: [{
      quantity: 2,
      product: {
        id: 'p1',
        ingredients: [{ ingredientId: 'i1', amount: 0.6 }],
      },
    }],
  });

  const updated = applyOrderInventory(
    { products: [product], ingredients: [ingredient] },
    soldOrder,
    'deduct',
  );

  assert.equal(updated.products[0].stock, 3);
  assert.equal(updated.ingredients[0].stock, 0);
  assert.equal(product.stock, 5);
  assert.equal(ingredient.stock, 1);
});

test('restores product and ingredient stock to three decimal places', () => {
  const restored = applyOrderInventory(
    {
      products: [{ id: 'p1', stock: 3 }],
      ingredients: [{ id: 'i1', stock: 0.125 }],
    },
    order({
      items: [{
        quantity: 2,
        product: {
          id: 'p1',
          ingredients: [{ ingredientId: 'i1', amount: 0.3333 }],
        },
      }],
    }),
    'restore',
  );

  assert.equal(restored.products[0].stock, 5);
  assert.equal(restored.ingredients[0].stock, 0.792);
});

test('ignores recipe references to ingredients absent from inventory', () => {
  const result = applyOrderInventory(
    { products: [], ingredients: [] },
    order({
      items: [{
        quantity: 1,
        product: { id: 'p1', ingredients: [{ ingredientId: 'missing', amount: 1 }] },
      }],
    }),
    'deduct',
  );

  assert.deepEqual(result.ingredients, []);
});

test('records cash and non-cash sales in the proper shift fields', () => {
  assert.deepEqual(
    recordOrderPayment(shift, order({ total: 45000, paymentMethod: 'Tunai' })),
    { ...shift, cashSales: 65000, expectedCash: 165000 },
  );
  assert.deepEqual(
    recordOrderPayment(shift, order({ total: 45000, paymentMethod: 'QRIS' })),
    { ...shift, nonCashSales: 75000 },
  );
});

test('reverses cash and non-cash sales and clamps reversals at zero', () => {
  const paid = recordOrderPayment(shift, order({ total: 45000, paymentMethod: 'Tunai' }));
  assert.deepEqual(
    reverseOrderPayment(paid, order({ total: 45000, paymentMethod: 'Tunai' })),
    shift,
  );
  assert.equal(reverseOrderPayment(shift, order({ total: 10000, paymentMethod: 'QRIS' })).nonCashSales, 20000);
  assert.equal(
    reverseOrderPayment(shift, order({ total: 200000, paymentMethod: 'Tunai' })).cashSales,
    0,
  );
});

test('reverses paid equal-split totals across their recorded payment methods', () => {
  const split = order({
    splitBillType: 'equal',
    splitPayments: [
      { isPaid: true, paymentMethod: 'Tunai', amount: 15000 },
      { isPaid: true, paymentMethod: 'QRIS', amount: 25000 },
      { isPaid: false, paymentMethod: 'Tunai', amount: 10000 },
    ],
  });
  const paidShift = recordCompletedEqualSplit(shift, split);
  assert.deepEqual(reverseOrderPayment(paidShift, split), shift);
});

test('records only paid equal-split amounts by payment method', () => {
  const result = recordCompletedEqualSplit(shift, order({
    splitPayments: [
      { isPaid: true, paymentMethod: 'Tunai', amount: 25000 },
      { isPaid: true, paymentMethod: 'QRIS', amount: 30000 },
      { isPaid: false, paymentMethod: 'Tunai', amount: 10000 },
    ],
  }));

  assert.equal(result.cashSales, 45000);
  assert.equal(result.nonCashSales, 60000);
  assert.equal(result.expectedCash, 145000);
});

test('records partial equal-split payments separately and reverses only amounts for the open shift', () => {
  const firstPayment = { guestIndex: 1, guestName: 'Tamu 1', amount: 15000, paymentMethod: 'Tunai', isPaid: true, recordedShiftId: 'shift-1' };
  const secondPayment = { guestIndex: 2, guestName: 'Tamu 2', amount: 20000, paymentMethod: 'QRIS', isPaid: true, recordedShiftId: 'shift-2' };
  const partialShift = recordEqualSplitPayments(shift, [firstPayment]);
  assert.equal(partialShift.cashSales, 35000);
  assert.equal(partialShift.expectedCash, 135000);

  const splitOrder = order({ splitBillType: 'equal', splitPayments: [firstPayment, secondPayment] });
  assert.equal(reverseOrderPayment(partialShift, splitOrder).cashSales, 20000);
  assert.equal(reverseOrderPayment(partialShift, splitOrder).nonCashSales, 30000);
});

test('updates loyalty counters and awards one point per Rp 10.000', () => {
  const customer = {
    id: 'c1',
    name: 'Pelanggan',
    phone: '',
    tier: 'Reguler',
    points: 2,
    totalOrders: 3,
    totalSpent: 50000,
  };
  const customers = [customer, { ...customer, id: 'c2' }];
  const updated = recordCustomerOrder(
    customers,
    order({ total: 29999, customer: { id: 'c1' } }),
  );

  assert.equal(updated[0].points, 4);
  assert.equal(updated[0].totalOrders, 4);
  assert.equal(updated[0].totalSpent, 79999);
  assert.equal(updated[1], customers[1]);
  assert.equal(customer.points, 2);
  assert.equal(recordCustomerOrder(customers, order()), customers);
});

test('reverses loyalty effects and infers effect flags for legacy orders', () => {
  const customer = { id: 'c1', name: 'Pelanggan', phone: '', tier: 'Reguler', points: 3, totalOrders: 2, totalSpent: 25000 };
  const updated = reverseCustomerOrder([customer], order({ total: 15000, customer: { id: 'c1' } }));
  assert.deepEqual(updated[0], { ...customer, points: 2, totalOrders: 1, totalSpent: 10000 });

  assert.deepEqual(getAppliedOrderEffects(order({ status: 'Selesai', amountPaid: 12000, customer: { id: 'c1' } })), {
    inventory: true, payment: true, loyalty: true,
  });
  assert.deepEqual(getAppliedOrderEffects(order({ status: 'Diproses' })), {
    inventory: true, payment: false, loyalty: false,
  });
  assert.deepEqual(getAppliedOrderEffects(order({ status: 'Selesai' })), {
    inventory: true, payment: false, loyalty: false,
  });
  const firstGuest = { guestIndex: 1, guestName: 'Tamu 1', amount: 5000, paymentMethod: 'Tunai', isPaid: true, recordedShiftId: 'shift-1', shiftRecorded: true };
  const secondGuest = { guestIndex: 2, guestName: 'Tamu 2', amount: 5000, paymentMethod: 'QRIS', isPaid: true };
  assert.deepEqual(getNewlyPaidSplitPayments(
    order({ status: 'Diproses', splitPayments: [firstGuest], appliedEffects: { inventory: true, payment: true, loyalty: false, shiftId: 'shift-1' } }),
    order({ status: 'Selesai', splitPayments: [firstGuest, secondGuest] }),
  ), [secondGuest]);
  const legacyPaidGuest = { guestIndex: 3, guestName: 'Tamu 3', amount: 7000, paymentMethod: 'Tunai', isPaid: true };
  const recordedGuest = { ...secondGuest, shiftRecorded: true };
  assert.deepEqual(getNewlyPaidSplitPayments(
    order({ status: 'Diproses', splitPayments: [legacyPaidGuest, recordedGuest] }),
    order({ status: 'Selesai', splitPayments: [legacyPaidGuest, recordedGuest] }),
  ), [legacyPaidGuest]);
  assert.deepEqual(getNewlyPaidSplitPayments(
    order({ status: 'Diproses', splitPayments: [firstGuest] }),
    order({ status: 'Selesai', splitPayments: [firstGuest, secondGuest] }),
  ), [secondGuest]);
  assert.deepEqual(getAppliedOrderEffects(order({ status: 'Selesai', amountPaid: 5000, isSplitBill: true, parentOrderId: 'parent' })), {
    inventory: true, payment: true, loyalty: false,
  });
  const ledger = new Set();
  assert.equal(claimOrderEffect(ledger, 'cancel', 'o1'), true);
  assert.equal(claimOrderEffect(ledger, 'cancel', 'o1'), false);
});

test('calculates discounted taxable totals, rounded tax, and delivery fee', () => {
  assert.deepEqual(calculateOrderTotals({
    subtotal: 10001,
    discountAmount: 1500,
    taxRate: 11,
    serviceRate: 5,
    deliveryFee: 10000,
  }), {
    discountAmount: 1500,
    taxableAmount: 8501,
    taxAmount: 935,
    serviceCharge: 425,
    deliveryFee: 10000,
    total: 19861,
  });
});

test('does not let a nominal discount make the taxable total negative', () => {
  assert.equal(calculateOrderTotals({ subtotal: 5000, discountAmount: 7000, taxRate: 11 }).total, 0);
});

test('splits uneven totals exactly and assigns remainder to the last guest', () => {
  assert.deepEqual(splitAmountEvenly(10001, 3), [3333, 3333, 3335]);
  assert.equal(splitAmountEvenly(10001, 3).reduce((sum, amount) => sum + amount, 0), 10001);
  assert.deepEqual(splitAmountEvenly(10001, 1), [10001]);
  assert.deepEqual(splitAmountEvenly(10001, 0), []);
});

test('allocates split discounts proportionally and assigns the outstanding remainder exactly', () => {
  const first = allocateSplitDiscount(3333, 10000, 1000);
  const second = allocateSplitDiscount(3333, 6667, 1000 - first);
  const last = allocateSplitDiscount(3334, 3334, 1000 - first - second);
  assert.deepEqual([first, second, last], [333, 333, 334]);
  assert.equal(first + second + last, 1000);
});

test('moves only active dine-in orders and leaves the source state unchanged', () => {
  const dineIn = order({ id: 'dine-in', tableNumber: 'A1', status: 'Diproses' });
  const completed = order({ id: 'done', tableNumber: 'A1', status: 'Selesai' });
  const takeAway = order({ id: 'takeaway', orderType: 'Take Away', tableNumber: 'A1', status: 'Diproses' });
  const orders = [dineIn, completed, takeAway];

  const moved = moveActiveTableOrder(orders, 'A1', 'B2');
  assert.equal(moved[0].tableNumber, 'B2');
  assert.equal(moved[0].notes, 'Pindah dari A1');
  assert.equal(moved[1], completed);
  assert.equal(moved[2], takeAway);
  assert.equal(dineIn.tableNumber, 'A1');
});

test('merges active table orders, recalculates fees, and closes the source bill', () => {
  const source = order({
    id: 'source', tableNumber: 'A1', status: 'Diproses',
    items: [{ totalPrice: 10000 }],
  });
  const target = order({
    id: 'target', tableNumber: 'B2', status: 'Diproses',
    items: [{ totalPrice: 20000 }],
  });
  const merged = mergeActiveTableOrders([source, target], 'A1', 'B2', {
    enableTax: true, taxRate: 10, enableService: true, serviceRate: 5,
  });

  assert.equal(merged[0].status, 'Dibatalkan');
  assert.equal(merged[0].notes, 'Tagihan digabung ke B2');
  assert.equal(merged[1].subtotal, 30000);
  assert.equal(merged[1].taxAmount, 3000);
  assert.equal(merged[1].serviceCharge, 1500);
  assert.equal(merged[1].total, 34500);
  assert.equal(target.items.length, 1);
  assert.deepEqual(mergeActiveTableOrders([source, target], 'A1', 'A1', {
    enableTax: false, taxRate: 10, enableService: false, serviceRate: 5,
  }), [source, target]);
});

test('syncs kitchen status with the order lifecycle and toggles completed item ids', () => {
  const preOrder = order({ id: 'pre', orderType: 'Pre-Order', status: 'Diproses' });
  const regular = order({ id: 'regular', status: 'Diproses', completedItemIds: [] });
  const ready = updateKitchenStatus([preOrder, regular], 'pre', 'Siap Saji');
  assert.equal(ready[0].status, 'Siap Diambil');
  assert.equal(ready[0].kitchenStatus, 'Siap Saji');
  assert.equal(updateKitchenStatus(ready, 'regular', 'Selesai')[1].status, 'Selesai');
  assert.equal(updateOrderStatus([preOrder], 'pre', 'Siap Diambil')[0].status, 'Siap Diambil');

  const checked = toggleKitchenItem([regular], 'regular', 'item-1');
  assert.deepEqual(checked[0].completedItemIds, ['item-1']);
  assert.deepEqual(toggleKitchenItem(checked, 'regular', 'item-1')[0].completedItemIds, []);
  assert.deepEqual(regular.completedItemIds, []);
});

test('applies partial split payments to the parent and completes it after the final bill', () => {
  const parent = order({ id: 'parent', status: 'Diproses', items: [{ totalPrice: 15000 }] });
  const paid = order({ id: 'paid', parentOrderId: 'parent', isSplitBill: true });
  const remaining = order({
    id: 'remaining', items: [{ totalPrice: 5000 }], subtotal: 5000,
    taxAmount: 550, serviceCharge: 0, total: 5550,
  });
  const partial = applySubBillPayment([parent], paid, remaining);
  assert.equal(partial[0], paid);
  assert.deepEqual(partial[1].items, remaining.items);
  assert.equal(partial[1].total, 5550);
  assert.equal(partial[1].status, 'Diproses');

  const final = applySubBillPayment(partial, { ...paid, id: 'paid-final' });
  assert.equal(final[2].status, 'Selesai');
  assert.equal(final[2].kitchenStatus, 'Selesai');
  assert.deepEqual(final[2].items, []);
  assert.equal(final[2].total, 0);
  assert.equal(isRevenueOrder(final[2]), false);
  assert.equal(isRevenueOrder({ ...paid, status: 'Selesai' }), true);
  assert.equal(isRevenueOrder({ ...order(), splitBillType: 'equal', isSplitBill: true }), true);
});

test('keeps reserved stock on the parent when a paid sub-bill is cancelled and returned', () => {
  const parent = order({
    id: 'parent', status: 'Selesai', isSplitBill: true, splitBillType: 'per_item',
    items: [], subtotal: 0, total: 0,
    appliedEffects: { inventory: false, payment: false, loyalty: false },
  });
  const child = order({
    id: 'child', status: 'Selesai', isSplitBill: true, parentOrderId: 'parent',
    orderNumber: '#0001-A', amountPaid: 10000, discountPercent: 10, discountNominal: 1000,
    items: [{ cartItemId: 'item-a', unitPrice: 10000, totalPrice: 10000, quantity: 1, product: { costPrice: 3000 } }],
    appliedEffects: { inventory: true, payment: true, loyalty: false, shiftId: 'shift-1' },
  });
  const result = cancelOrderAndReopenParent([child, parent], 'child', {
    enableTax: true, taxRate: 10, enableService: true, serviceRate: 5,
  });

  assert.equal(result.restoreInventory, false);
  assert.equal(result.orders[0].status, 'Dibatalkan');
  assert.deepEqual(result.orders[0].appliedEffects, { inventory: false, payment: false, loyalty: false });
  assert.equal(result.orders[1].status, 'Diproses');
  assert.equal(result.orders[1].items[0].cartItemId, 'item-a');
  assert.equal(result.orders[1].subtotal, 10000);
  assert.equal(result.orders[1].discountNominal, 1000);
  assert.equal(result.orders[1].taxAmount, 900);
  assert.equal(result.orders[1].serviceCharge, 450);
  assert.equal(result.orders[1].total, 10350);
  assert.equal(result.orders[1].appliedEffects.inventory, true);
  assert.equal(parent.items.length, 0);
});

test('does not restore inventory for an unreserved draft when it is cancelled', () => {
  const draft = order({ id: 'draft', status: 'Draft', appliedEffects: undefined });
  const result = cancelOrderAndReopenParent([draft], 'draft', {
    enableTax: false, taxRate: 11, enableService: false, serviceRate: 5,
  });
  assert.equal(result.restoreInventory, false);
  assert.equal(result.orders[0].status, 'Dibatalkan');
  const heldOrder = order({ id: 'held', status: 'Diproses', appliedEffects: { inventory: true, payment: false, loyalty: false } });
  assert.equal(cancelOrderAndReopenParent([heldOrder], 'held', {
    enableTax: false, taxRate: 11, enableService: false, serviceRate: 5,
  }).restoreInventory, true);
});

