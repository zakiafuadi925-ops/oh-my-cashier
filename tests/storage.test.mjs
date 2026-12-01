import assert from 'node:assert/strict';
import test from 'node:test';

import { safeLoad, safeSave } from '../src/lib/storage.ts';

function installLocalStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  };
  return values;
}

test('migrates valid data from the previous key and fills optional schema defaults', () => {
  const values = installLocalStorage({
    ohmycashier_products: JSON.stringify([{
      id: 'legacy-product',
      name: 'Kopi',
      category: 'Minuman',
      price: 15000,
    }]),
  });

  const products = safeLoad('omc_products', []);
  assert.equal(products[0].id, 'legacy-product');
  assert.equal(products[0].costPrice, 0);
  assert.equal(products[0].unit, 'pcs');
  assert.deepEqual(JSON.parse(values.get('omc_products')), products);
  assert.ok(values.has('ohmycashier_products'));
});

test('uses fallback when a legacy storage value is malformed JSON', () => {
  const values = installLocalStorage({ kasgo_categories: '{bad json' });
  const fallback = ['Minuman'];
  assert.deepEqual(safeLoad('omc_categories', fallback), fallback);
  assert.equal(values.get('omc_recovery_kasgo_categories'), '{bad json');
});

test('preserves an invalid current value and recovers from a valid legacy key', () => {
  const values = installLocalStorage({
    omc_categories: JSON.stringify(['valid', 42]),
    ohmycashier_categories: JSON.stringify(['Minuman', 'Makanan']),
  });

  assert.deepEqual(safeLoad('omc_categories', []), ['Minuman', 'Makanan']);
  assert.equal(values.get('omc_recovery_omc_categories'), JSON.stringify(['valid', 42]));
  assert.deepEqual(JSON.parse(values.get('omc_categories')), ['Minuman', 'Makanan']);
});

test('skips saving values that fail their storage schema', () => {
  const values = installLocalStorage({ omc_categories: JSON.stringify(['Minuman']) });

  safeSave('omc_categories', ['Minuman', 42]);
  assert.deepEqual(JSON.parse(values.get('omc_categories')), ['Minuman']);

  safeSave('omc_products', [{ id: 'missing-required-fields' }]);
  assert.equal(values.has('omc_products'), false);
});
