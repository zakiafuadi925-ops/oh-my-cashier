import type { Ingredient, Order, Product } from '../types';

export interface InventoryState {
  products: Product[];
  ingredients: Ingredient[];
}

/**
 * Apply or reverse inventory effects for a single order.
 * Product stock is measured in whole items; recipe ingredient stock is rounded
 * to three decimal places to match the inventory workflow.
 */
export function applyOrderInventory(
  inventory: InventoryState,
  order: Order,
  direction: 'deduct' | 'restore'
): InventoryState {
  const products = inventory.products.map((product) => {
    const item = order.items.find((entry) => entry.product.id === product.id);
    if (!item) return product;

    return {
      ...product,
      stock:
        direction === 'deduct'
          ? Math.max(0, product.stock - item.quantity)
          : product.stock + item.quantity,
    };
  });

  const ingredients = [...inventory.ingredients];
  for (const item of order.items) {
    for (const recipe of item.product.ingredients ?? []) {
      const index = ingredients.findIndex((ingredient) => ingredient.id === recipe.ingredientId);
      if (index === -1) continue;

      const amount = recipe.amount * item.quantity;
      const nextStock =
        direction === 'deduct'
          ? Math.max(0, +(ingredients[index].stock - amount).toFixed(3))
          : +(ingredients[index].stock + amount).toFixed(3);

      ingredients[index] = { ...ingredients[index], stock: nextStock };
    }
  }

  return { products, ingredients };
}

