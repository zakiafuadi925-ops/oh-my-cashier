import assert from 'node:assert/strict';
import test from 'node:test';

import { safeLoad } from '../src/lib/storage.ts';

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
  installLocalStorage({ kasgo_categories: '{bad json' });
  const fallback = ['Minuman'];
  assert.deepEqual(safeLoad('omc_categories', fallback), fallback);
});
