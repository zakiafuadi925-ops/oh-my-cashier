import assert from 'node:assert/strict';
import test from 'node:test';

import { BACKUP_SCHEMA_VERSION, buildBackupPayload, validateBackupJson } from '../src/utils/mobileStorage.ts';

const settings = {
  storeName: 'OMC Test',
  branchName: 'Outlet',
  address: '',
  taxRate: 11,
  enableTax: false,
  serviceRate: 0,
  enableService: false,
  receiptFooter: '',
  paperWidth: '58mm',
  printerType: 'ESC/POS',
  currencySymbol: 'Rp',
  supervisorPin: '1234',
};

const shift = {
  id: 'shift-1',
  cashierName: 'Kasir',
  startTime: '2026-01-01T08:00:00.000Z',
  initialCash: 100000,
  cashSales: 0,
  nonCashSales: 0,
  cashIn: 0,
  cashOut: 0,
  expectedCash: 100000,
  status: 'Open',
  entries: [],
};

const makeBackup = () => buildBackupPayload({
  products: [{
    id: 'p1',
    name: 'Kopi',
    category: 'Minuman',
    price: 15000,
    costPrice: 5000,
    stock: 10,
    unit: 'cup',
    barcode: '',
  }],
  categories: ['Minuman'],
  customers: [],
  ingredients: [],
  orders: [],
  activeShift: shift,
  settings,
});

test('exports current backup schema version and validates complete backup', () => {
  const backup = makeBackup();
  assert.equal(backup.schemaVersion, BACKUP_SCHEMA_VERSION);

  const result = validateBackupJson(JSON.stringify(backup));
  assert.equal(result.valid, true);
  assert.equal(result.data?.data.products[0].name, 'Kopi');
  assert.equal(result.data?.schemaVersion, BACKUP_SCHEMA_VERSION);
});

test('migrates a valid legacy backup without schemaVersion', () => {
  const backup = makeBackup();
  delete backup.schemaVersion;

  const result = validateBackupJson(JSON.stringify(backup));
  assert.equal(result.valid, true);
  assert.equal(result.data?.schemaVersion, BACKUP_SCHEMA_VERSION);
});

test('fills safe defaults for legacy backups without shift or store settings', () => {
  const backup = makeBackup();
  delete backup.schemaVersion;
  delete backup.data.shift;
  delete backup.data.settings;

  const result = validateBackupJson(JSON.stringify(backup));
  assert.equal(result.valid, true);
  assert.equal(result.data?.data.shift.status, 'Open');
  assert.equal(result.data?.data.settings.storeName, 'Oh My Cashier Cafe & Resto');
});

test('rejects malformed records instead of restoring invalid data', () => {
  const backup = makeBackup();
  backup.data.products[0].name = undefined;

  const result = validateBackupJson(JSON.stringify(backup));
  assert.equal(result.valid, false);
  assert.match(result.error, /products\.0\.name/);
});

test('rejects unknown app formats and unsupported future schemas', () => {
  assert.equal(
    validateBackupJson(JSON.stringify({ app: 'Unknown', data: {} })).valid,
    false,
  );

  const future = makeBackup();
  future.schemaVersion = BACKUP_SCHEMA_VERSION + 1;
  const result = validateBackupJson(JSON.stringify(future));
  assert.equal(result.valid, false);
  assert.match(result.error, /mendukung hingga versi/);
});

test('preserves split payment data through backup validation', () => {
  const backup = makeBackup();
  backup.data.orders = [{
    id: 'o1',
    orderNumber: '#0001',
    createdAt: '2026-01-01T09:00:00.000Z',
    items: [],
    subtotal: 10000,
    discountPercent: 0,
    discountNominal: 0,
    taxPercent: 0,
    taxAmount: 0,
    serviceCharge: 0,
    total: 10000,
    totalCost: 0,
    grossProfit: 10000,
    paymentMethod: 'Tunai',
    amountPaid: 10000,
    changeAmount: 0,
    orderType: 'Dine In',
    cashierName: 'Kasir',
    status: 'Selesai',
    splitPayments: [{
      guestIndex: 0,
      guestName: 'Tamu 1',
      amount: 10000,
      paymentMethod: 'Tunai',
      isPaid: true,
      recordedShiftId: 'shift-1',
      shiftRecorded: true,
    }],
    appliedEffects: { inventory: true, payment: true, loyalty: false, shiftId: 'shift-1' },
  }];

  const result = validateBackupJson(JSON.stringify(backup));
  assert.equal(result.valid, true);
  assert.equal(result.data?.data.orders[0].splitPayments?.[0].amount, 10000);
  assert.equal(result.data?.data.orders[0].splitPayments?.[0].recordedShiftId, 'shift-1');
  assert.deepEqual(result.data?.data.orders[0].appliedEffects, {
    inventory: true, payment: true, loyalty: false, shiftId: 'shift-1',
  });
});

test('rejects backup files larger than the 15 MB import limit', () => {
  const result = validateBackupJson(' '.repeat(15 * 1024 * 1024 + 1));
  assert.equal(result.valid, false);
  assert.match(result.error, /15 MB/);
});

