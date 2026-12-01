import type { KitchenStatus, Order } from '../types';
import { calculateOrderTotals } from './totals.ts';

export interface OrderTotalsSettings {
  enableTax: boolean;
  taxRate: number;
  enableService: boolean;
  serviceRate: number;
}

function isActiveDineInOrder(order: Order, tableNumber: string): boolean {
  return order.orderType === 'Dine In'
    && order.tableNumber === tableNumber
    && order.status !== 'Selesai'
    && order.status !== 'Dibatalkan';
}

export function updateOrderStatus(
  orders: Order[],
  orderId: string,
  status: Order['status'],
): Order[] {
  return orders.map((order) => order.id === orderId ? { ...order, status } : order);
}

export function updateKitchenStatus(
  orders: Order[],
  orderId: string,
  kitchenStatus: KitchenStatus,
): Order[] {
  return orders.map((order) => {
    if (order.id !== orderId) return order;
    let status = order.status;
    if (kitchenStatus === 'Siap Saji') {
      status = order.orderType === 'Pre-Order' ? 'Siap Diambil' : 'Diproses';
    } else if (kitchenStatus === 'Selesai') {
      status = 'Selesai';
    }
    return { ...order, kitchenStatus, status };
  });
}

export function toggleKitchenItem(
  orders: Order[],
  orderId: string,
  cartItemId: string,
): Order[] {
  return orders.map((order) => {
    if (order.id !== orderId) return order;
    const current = order.completedItemIds ?? [];
    const completedItemIds = current.includes(cartItemId)
      ? current.filter((id) => id !== cartItemId)
      : [...current, cartItemId];
    return { ...order, completedItemIds };
  });
}

export function moveActiveTableOrder(orders: Order[], fromTable: string, toTable: string): Order[] {
  if (fromTable === toTable) return orders;
  return orders.map((order) => {
    if (!isActiveDineInOrder(order, fromTable)) return order;
    return {
      ...order,
      tableNumber: toTable,
      notes: order.notes ? `${order.notes} (Pindah dari ${fromTable})` : `Pindah dari ${fromTable}`,
    };
  });
}

export function mergeActiveTableOrders(
  orders: Order[],
  sourceTable: string,
  targetTable: string,
  settings: OrderTotalsSettings,
): Order[] {
  if (sourceTable === targetTable) return orders;
  const sourceOrder = orders.find((order) => isActiveDineInOrder(order, sourceTable));
  const targetOrder = orders.find((order) => isActiveDineInOrder(order, targetTable));
  if (!sourceOrder || !targetOrder) return orders;

  const items = [...targetOrder.items, ...sourceOrder.items];
  const subtotal = items.reduce((sum, item) => sum + item.totalPrice, 0);
  const totals = calculateOrderTotals({
    subtotal,
    taxRate: settings.enableTax ? settings.taxRate : 0,
    serviceRate: settings.enableService ? settings.serviceRate : 0,
  });

  return orders.map((order) => {
    if (order.id === targetOrder.id) {
      return {
        ...order,
        items,
        subtotal,
        taxAmount: totals.taxAmount,
        serviceCharge: totals.serviceCharge,
        total: totals.total,
        notes: order.notes ? `${order.notes} (Gabungan dari ${sourceTable})` : `Gabungan dari ${sourceTable}`,
      };
    }
    if (order.id === sourceOrder.id) {
      return { ...order, status: 'Dibatalkan', notes: `Tagihan digabung ke ${targetTable}` };
    }
    return order;
  });
}

export function applySubBillPayment(orders: Order[], paidOrder: Order, remainingOrder?: Order): Order[] {
  let updated = [paidOrder, ...orders];
  if (remainingOrder) {
    updated = updated.map((order) => order.id === paidOrder.parentOrderId
      ? {
          ...order,
          items: remainingOrder.items,
          subtotal: remainingOrder.subtotal,
          taxAmount: remainingOrder.taxAmount,
          serviceCharge: remainingOrder.serviceCharge,
          total: remainingOrder.total,
        }
      : order);
  } else if (paidOrder.parentOrderId) {
    updated = updated.map((order) => order.id === paidOrder.parentOrderId
      ? { ...order, status: 'Selesai', kitchenStatus: 'Selesai' }
      : order);
  }
  return updated;
}

export function applyEqualSplitProgress(orders: Order[], updatedOrder: Order): Order[] {
  return orders.map((order) => order.id === updatedOrder.id ? updatedOrder : order);
}
