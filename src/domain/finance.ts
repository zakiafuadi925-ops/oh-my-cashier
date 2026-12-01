import type { Customer, Order, Shift } from '../types';

export function recordOrderPayment(shift: Shift, order: Order): Shift {
  const isCash = order.paymentMethod === 'Tunai';
  return {
    ...shift,
    cashSales: isCash ? shift.cashSales + order.total : shift.cashSales,
    nonCashSales: isCash ? shift.nonCashSales : shift.nonCashSales + order.total,
    expectedCash: isCash ? shift.expectedCash + order.total : shift.expectedCash,
  };
}

export function reverseOrderPayment(shift: Shift, order: Order): Shift {
  if (order.splitBillType === 'equal' && order.splitPayments) {
    const paidPayments = order.splitPayments.filter((payment) => payment.isPaid);
    const cashAmount = paidPayments
      .filter((payment) => payment.paymentMethod === 'Tunai')
      .reduce((sum, payment) => sum + payment.amount, 0);
    const nonCashAmount = paidPayments
      .filter((payment) => payment.paymentMethod !== 'Tunai')
      .reduce((sum, payment) => sum + payment.amount, 0);
    return {
      ...shift,
      cashSales: Math.max(0, shift.cashSales - cashAmount),
      nonCashSales: Math.max(0, shift.nonCashSales - nonCashAmount),
      expectedCash: Math.max(0, shift.expectedCash - cashAmount),
    };
  }

  const isCash = order.paymentMethod === 'Tunai';
  return {
    ...shift,
    cashSales: isCash ? Math.max(0, shift.cashSales - order.total) : shift.cashSales,
    nonCashSales: isCash ? shift.nonCashSales : Math.max(0, shift.nonCashSales - order.total),
    expectedCash: isCash ? Math.max(0, shift.expectedCash - order.total) : shift.expectedCash,
  };
}

export function reverseCustomerOrder(customers: Customer[], order: Order): Customer[] {
  if (!order.customer) return customers;
  const customerId = order.customer.id;
  const removedPoints = Math.floor(order.total / 10000);
  return customers.map((customer) => customer.id === customerId
    ? {
        ...customer,
        totalOrders: Math.max(0, customer.totalOrders - 1),
        totalSpent: Math.max(0, customer.totalSpent - order.total),
        points: Math.max(0, customer.points - removedPoints),
      }
    : customer);
}

export function recordCompletedEqualSplit(shift: Shift, order: Order): Shift {
  const paidPayments = (order.splitPayments ?? []).filter((payment) => payment.isPaid);
  const cashSum = paidPayments
    .filter((payment) => payment.paymentMethod === 'Tunai')
    .reduce((sum, payment) => sum + payment.amount, 0);
  const nonCashSum = paidPayments
    .filter((payment) => payment.paymentMethod !== 'Tunai')
    .reduce((sum, payment) => sum + payment.amount, 0);

  return {
    ...shift,
    cashSales: shift.cashSales + cashSum,
    nonCashSales: shift.nonCashSales + nonCashSum,
    expectedCash: shift.expectedCash + cashSum,
  };
}

export function recordCustomerOrder(customers: Customer[], order: Order): Customer[] {
  if (!order.customer) return customers;

  const customerId = order.customer.id;
  const addedPoints = Math.floor(order.total / 10000);
  return customers.map((customer) =>
    customer.id === customerId
      ? {
          ...customer,
          totalOrders: customer.totalOrders + 1,
          totalSpent: customer.totalSpent + order.total,
          points: customer.points + addedPoints,
        }
      : customer
  );
}

