import assert from 'node:assert/strict';
import test from 'node:test';

import { recordCompletedEqualSplit, recordCustomerOrder, recordOrderPayment, reverseOrderPayment } from '../src/domain/finance.ts';
import { applyOrderInventory } from '../src/domain/stock.ts';
import { calculateOrderTotals, splitAmountEvenly } from '../src/domain/totals.ts';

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

test('reverses only cash and clamps reversal at zero', () => {
  const paid = recordOrderPayment(shift, order({ total: 45000, paymentMethod: 'Tunai' }));
  assert.deepEqual(
    reverseOrderPayment(paid, order({ total: 45000, paymentMethod: 'Tunai' })),
    shift,
  );
  assert.deepEqual(
    reverseOrderPayment(shift, order({ total: 45000, paymentMethod: 'QRIS' })),
    shift,
  );
  assert.equal(
    reverseOrderPayment(shift, order({ total: 200000, paymentMethod: 'Tunai' })).cashSales,
    0,
  );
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

test('calculates discounted taxable totals, rounded tax, and delivery fee', () => {
  assert.deepEqual(calculateOrderTotals({
    subtotal: 10001,
    discountAmount: 1500,
    taxRate: 11,
    deliveryFee: 10000,
  }), {
    discountAmount: 1500,
    taxableAmount: 8501,
    taxAmount: 935,
    deliveryFee: 10000,
    total: 19436,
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

