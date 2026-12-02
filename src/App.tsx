import React, { useState, useEffect, useRef } from 'react';
import {
  INITIAL_PRODUCTS,
  INITIAL_CATEGORIES,
  INITIAL_CUSTOMERS,
  INITIAL_INGREDIENTS,
  INITIAL_ORDERS,
  INITIAL_SHIFT,
  INITIAL_SETTINGS,
} from './mockData';
import {
  Product,
  Customer,
  Ingredient,
  Order,
  Shift,
  ShiftCashEntry,
  StoreSettings,
  KitchenStatus,
  OhMyCashierBackupData,
  LicenseInfo,
  AppTheme,
} from './types';
import { loadLicenseInfo } from './utils/license';
import { Header } from './components/Header';
import { Sidebar, NavTab } from './components/Sidebar';
import { POSView } from './components/POS/POSView';
import { KitchenDisplayView } from './components/Kitchen/KitchenDisplayView';
import { TransactionHistory } from './components/Transactions/TransactionHistory';
import { ProductManagement } from './components/Products/ProductManagement';
import { IngredientsView } from './components/Inventory/IngredientsView';
import { ShiftManagement } from './components/Shift/ShiftManagement';
import { ReportsView } from './components/Reports/ReportsView';
import { SettingsView } from './components/Settings/SettingsView';
import { ReceiptModal } from './components/POS/ReceiptModal';
import { ActivationModal } from './components/Settings/ActivationModal';
import { safeLoad, safeSave, safeGet, safeSet } from './lib/storage';
import { applyOrderInventory } from './domain/stock';
import {
  applyEqualSplitProgress,
  applySubBillPayment,
  cancelOrderAndReopenParent,
  mergeActiveTableOrders,
  moveActiveTableOrder,
  toggleKitchenItem,
  updateKitchenStatus as updateOrdersKitchenStatus,
  updateOrderStatus as updateOrdersStatus,
} from './domain/orders';
import {
  recordCustomerOrder,
  recordEqualSplitPayments,
  recordOrderPayment,
  reverseCustomerOrder,
  reverseOrderPayment,
} from './domain/finance';
import { claimOrderEffect, getAppliedOrderEffects, getNewlyPaidSplitPayments } from './domain/orderEffects';

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<NavTab>('pos');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [cartCount, setCartCount] = useState<number>(() => {
    try {
      const saved =
        localStorage.getItem('omc_active_cart') ||
        localStorage.getItem('ohmycashier_active_cart') ||
        localStorage.getItem('kasgo_active_cart');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed)
          ? parsed.reduce((sum: number, item: any) => sum + (item.quantity || 1), 0)
          : 0;
      }
    } catch {}
    return 0;
  });

  // Application Data States (persisted to browser localStorage via Zod-validated omc_ keys)
  const [products, setProducts] = useState<Product[]>(() =>
    safeLoad('omc_products', INITIAL_PRODUCTS)
  );
  const [categories, setCategories] = useState<string[]>(() =>
    safeLoad('omc_categories', INITIAL_CATEGORIES)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    safeLoad('omc_customers', INITIAL_CUSTOMERS)
  );
  const [ingredients, setIngredients] = useState<Ingredient[]>(() =>
    safeLoad('omc_ingredients', INITIAL_INGREDIENTS)
  );
  const [orders, setOrders] = useState<Order[]>(() =>
    safeLoad('omc_orders', INITIAL_ORDERS)
  );
  const orderEffectLedger = useRef(new Set<string>());
  const [activeShift, setActiveShift] = useState<Shift>(() =>
    safeLoad('omc_shift', INITIAL_SHIFT)
  );
  const [settings, setSettings] = useState<StoreSettings>(() =>
    safeLoad('omc_settings', INITIAL_SETTINGS)
  );
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>(() => loadLicenseInfo());

  // UI Theme state ('cyberpunk' as default or persisted from localStorage)
  const [theme, setTheme] = useState<AppTheme>(() =>
    safeGet<AppTheme>('omc_theme', 'cyberpunk')
  );

  // Sync theme changes to html class and localStorage
  useEffect(() => {
    safeSet('omc_theme', theme);
    if (theme === 'cyberpunk') {
      document.documentElement.classList.add('theme-cyberpunk');
    } else {
      document.documentElement.classList.remove('theme-cyberpunk');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'cyberpunk' ? 'slate' : 'cyberpunk'));
  };

  // Sync state changes to localStorage with Zod validation
  useEffect(() => {
    safeSave('omc_products', products);
  }, [products]);

  useEffect(() => {
    safeSave('omc_categories', categories);
  }, [categories]);

  useEffect(() => {
    safeSave('omc_customers', customers);
  }, [customers]);

  useEffect(() => {
    safeSave('omc_ingredients', ingredients);
  }, [ingredients]);

  useEffect(() => {
    safeSave('omc_orders', orders);
  }, [orders]);

  useEffect(() => {
    safeSave('omc_shift', activeShift);
  }, [activeShift]);

  useEffect(() => {
    safeSave('omc_settings', settings);
  }, [settings]);

  // Test receipt modal from Settings
  const [testReceiptOrder, setTestReceiptOrder] = useState<Order | null>(null);
  const [isGlobalLicenseModalOpen, setIsGlobalLicenseModalOpen] = useState<boolean>(false);

  // Handler: When an order is successfully completed in POS
  const handleOrderCompleted = (newOrder: Order) => {
    if (orders.some((order) => order.id === newOrder.id)
      || !claimOrderEffect(orderEffectLedger.current, 'complete', newOrder.id)) return;
    const paymentRecorded = activeShift.status === 'Open';
    const trackedOrder: Order = {
      ...newOrder,
      appliedEffects: {
        inventory: true,
        payment: paymentRecorded,
        loyalty: Boolean(newOrder.customer),
        shiftId: paymentRecorded ? activeShift.id : undefined,
      },
    };
    // 1. Add to orders list
    setOrders((prev) => [trackedOrder, ...prev]);

    // 2. Reduce product and recipe ingredient stocks
    setProducts((prev) => applyOrderInventory({ products: prev, ingredients: [] }, trackedOrder, 'deduct').products);
    setIngredients((prev) => applyOrderInventory({ products: [], ingredients: prev }, trackedOrder, 'deduct').ingredients);

    // 3. Update shift metrics
    if (paymentRecorded) {
      setActiveShift((prev) => prev.status === 'Open' ? recordOrderPayment(prev, trackedOrder) : prev);
    }

    // 4. Update customer loyalty if customer is attached
    if (trackedOrder.appliedEffects?.loyalty) {
      setCustomers((prev) => recordCustomerOrder(prev, trackedOrder));
    }
  };

  // Handler: Void / Cancel order
  const handleCancelOrder = (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder || targetOrder.status === 'Dibatalkan'
      || !claimOrderEffect(orderEffectLedger.current, 'cancel', orderId)) return;
    const effects = getAppliedOrderEffects(targetOrder);
    const cancellation = cancelOrderAndReopenParent(orders, orderId, settings);

    // Restore product and recipe stock unless the returned sub-bill items move back to its parent.
    if (cancellation.restoreInventory) {
      setProducts((prev) => applyOrderInventory({ products: prev, ingredients: [] }, targetOrder, 'restore').products);
      setIngredients((prev) => applyOrderInventory({ products: [], ingredients: prev }, targetOrder, 'restore').ingredients);
    }

    // Reverse the recorded payment effect in its original shift.
    const isEqualSplit = targetOrder.splitBillType === 'equal';
    if (effects.payment && activeShift.status === 'Open'
      && (isEqualSplit || !effects.shiftId || effects.shiftId === activeShift.id)) {
      setActiveShift((prev) => prev.id === activeShift.id && prev.status === 'Open'
        ? reverseOrderPayment(prev, targetOrder)
        : prev);
    }
    if (effects.loyalty) {
      setCustomers((prev) => reverseCustomerOrder(prev, targetOrder));
    }

    // Set status to cancelled
    setOrders((prev) => cancelOrderAndReopenParent(prev, orderId, settings).orders);
  };

  // Handler: Update order status (for Pre-Order lifecycle: Diproses -> Siap Diambil -> Selesai)
  const handleUpdateOrderStatus = (
    orderId: string,
    newStatus: 'Selesai' | 'Siap Diambil' | 'Diproses'
  ) => {
    setOrders((prev) => updateOrdersStatus(prev, orderId, newStatus));
  };

  // Handler: Update Kitchen status (KDS lifecycle: Antre -> Dimasak -> Siap Saji -> Selesai)
  const handleUpdateKitchenStatus = (orderId: string, newStatus: KitchenStatus) => {
    setOrders((prev) => updateOrdersKitchenStatus(prev, orderId, newStatus));
  };

  // Handler: Toggle kitchen item check in checklist
  const handleToggleKitchenItemCheck = (orderId: string, cartItemId: string) => {
    setOrders((prev) => toggleKitchenItem(prev, orderId, cartItemId));
  };

  // Handler: Move Table (Pindah Meja)
  const handleMoveTable = (fromTable: string, toTable: string) => {
    setOrders((prev) => moveActiveTableOrder(prev, fromTable, toTable));
  };

  // Handler: Merge Tables (Gabung Meja)
  const handleMergeTables = (sourceTable: string, targetTable: string) => {
    setOrders((prev) => mergeActiveTableOrders(prev, sourceTable, targetTable, settings));
  };

  // Handler: Hold Order To Table (Simpan Meja / Open Bill)
  const handleHoldOrderToTable = (holdOrder: Order) => {
    if (orders.some((order) => order.id === holdOrder.id)
      || !claimOrderEffect(orderEffectLedger.current, 'hold', holdOrder.id)) return;
    const trackedOrder: Order = {
      ...holdOrder,
      appliedEffects: { inventory: true, payment: false, loyalty: false },
    };
    // 1. Add to orders
    setOrders((prev) => [trackedOrder, ...prev]);

    // 2. Reduce product and recipe ingredient stocks
    setProducts((prev) => applyOrderInventory({ products: prev, ingredients: [] }, trackedOrder, 'deduct').products);
    setIngredients((prev) => applyOrderInventory({ products: [], ingredients: prev }, trackedOrder, 'deduct').ingredients);
  };

  // Handler: Pay Sub-Bill from Split Bill
  const handlePaySubBill = (paidOrder: Order, remainingOrder?: Order) => {
    if (orders.some((order) => order.id === paidOrder.id)
      || !claimOrderEffect(orderEffectLedger.current, 'sub-bill', paidOrder.id)) return;
    const paymentRecorded = activeShift.status === 'Open';
    const trackedOrder: Order = {
      ...paidOrder,
      appliedEffects: {
        // The parent bill already deducted these items; this flag lets void restore this sub-bill's share.
        inventory: true,
        payment: paymentRecorded,
        loyalty: false,
        shiftId: paymentRecorded ? activeShift.id : undefined,
      },
    };
    // Record paid sub-order into orders
    setOrders((prev) => applySubBillPayment(prev, trackedOrder, remainingOrder));

    // Update shift metrics
    if (paymentRecorded) {
      setActiveShift((prev) => prev.status === 'Open' ? recordOrderPayment(prev, trackedOrder) : prev);
    }
  };

  // Handler: Complete Equal Split Progress
  const handleCompleteEqualSplit = (updatedMasterOrder: Order) => {
    const existingOrder = orders.find((order) => order.id === updatedMasterOrder.id);
    const previousEffects = getAppliedOrderEffects(existingOrder ?? updatedMasterOrder);
    const isComplete = updatedMasterOrder.status === 'Selesai';
    const isFirstCompletion = isComplete && existingOrder?.status !== 'Selesai';
    const newlyPaidPayments = getNewlyPaidSplitPayments(existingOrder, updatedMasterOrder);
    const newlyPaidGuestIndexes = new Set(newlyPaidPayments.map((payment) => payment.guestIndex));
    const newlyRecordedPayments: NonNullable<Order['splitPayments']> = [];
    const splitPayments = (updatedMasterOrder.splitPayments ?? []).map((payment) => {
      if (!newlyPaidGuestIndexes.has(payment.guestIndex)) return payment;
      if (activeShift.status !== 'Open') return { ...payment, shiftRecorded: true };
      if (!claimOrderEffect(orderEffectLedger.current, `equal-split-${payment.guestIndex}`, updatedMasterOrder.id)) {
        return { ...payment, shiftRecorded: true };
      }
      const recordedPayment = { ...payment, recordedShiftId: activeShift.id, shiftRecorded: true };
      newlyRecordedPayments.push(recordedPayment);
      return recordedPayment;
    });
    const recordPayment = newlyRecordedPayments.length > 0;
    const recordLoyalty = isFirstCompletion && Boolean(updatedMasterOrder.customer)
      && !previousEffects.loyalty
      && claimOrderEffect(orderEffectLedger.current, 'equal-split-loyalty', updatedMasterOrder.id);
    const trackedOrder: Order = {
      ...updatedMasterOrder,
      splitPayments,
      appliedEffects: {
        ...previousEffects,
        payment: previousEffects.payment || recordPayment,
        loyalty: previousEffects.loyalty || recordLoyalty,
        shiftId: recordPayment ? activeShift.id : previousEffects.shiftId,
      },
    };
    setOrders((prev) => applyEqualSplitProgress(prev, trackedOrder));

    // Record each newly paid guest once, even while other guests still have a balance.
    if (recordPayment) {
      setActiveShift((prev) => prev.status === 'Open'
        ? recordEqualSplitPayments(prev, newlyRecordedPayments)
        : prev);
    }
    if (recordLoyalty) {
      setCustomers((prev) => recordCustomerOrder(prev, trackedOrder));
    }
  };

  // Product CRUD
  const handleAddProduct = (newProd: Product) => {
    setProducts((prev) => [newProd, ...prev]);
    if (!categories.includes(newProd.category)) {
      setCategories((prev) => [...prev, newProd.category]);
    }
  };

  const handleUpdateProduct = (updated: Product) => {
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const handleAddCategory = (cat: string) => {
    if (!categories.includes(cat)) {
      setCategories((prev) => [...prev, cat]);
    }
  };

  const handleDeleteCategory = (cat: string) => {
    setCategories((prev) => prev.filter((c) => c !== cat));
  };

  const handleAdjustStock = (productId: string, newStock: number, _reason: string) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, stock: newStock } : p))
    );
  };

  // Ingredient Handlers
  const handleAddIngredient = (ing: Ingredient) => {
    setIngredients((prev) => [ing, ...prev]);
  };

  const handleUpdateIngredient = (updated: Ingredient) => {
    setIngredients((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
  };

  const handleDeleteIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((i) => i.id !== id));
  };

  const handleRestockIngredient = (id: string, additionalAmount: number) => {
    setIngredients((prev) =>
      prev.map((i) => (i.id === id ? { ...i, stock: i.stock + additionalAmount } : i))
    );
  };

  // Customer handler
  const handleAddCustomer = (newCustomer: Customer) => {
    setCustomers((prev) => [newCustomer, ...prev]);
  };

  // Shift Handlers
  const handleAddCashEntry = (entry: ShiftCashEntry) => {
    setActiveShift((prev) => {
      const isCashIn = entry.type === 'Kas Masuk';
      const newCashIn = isCashIn ? prev.cashIn + entry.amount : prev.cashIn;
      const newCashOut = !isCashIn ? prev.cashOut + entry.amount : prev.cashOut;
      const newExpected = isCashIn
        ? prev.expectedCash + entry.amount
        : prev.expectedCash - entry.amount;

      return {
        ...prev,
        cashIn: newCashIn,
        cashOut: newCashOut,
        expectedCash: newExpected,
        entries: [entry, ...prev.entries],
      };
    });
  };

  const handleCloseShift = (actualCash: number) => {
    setActiveShift((prev) => ({
      ...prev,
      actualCash,
      discrepancy: actualCash - prev.expectedCash,
      endTime: new Date().toISOString(),
      status: 'Closed',
    }));
  };

  const handleStartNewShift = (cashierName: string, initialCash: number) => {
    const newShift: Shift = {
      id: `shift-${Date.now()}`,
      cashierName,
      startTime: new Date().toISOString(),
      initialCash,
      cashSales: 0,
      nonCashSales: 0,
      cashIn: 0,
      cashOut: 0,
      expectedCash: initialCash,
      status: 'Open',
      entries: [],
    };
    setActiveShift(newShift);
  };

  // Handler: Restore Complete Database (.json)
  const handleRestoreFullDatabase = (backup: OhMyCashierBackupData) => {
    if (!backup?.data) return;

    const {
      products: restoredProducts,
      categories: restoredCategories,
      customers: restoredCustomers,
      ingredients: restoredIngredients,
      orders: restoredOrders,
      shift: restoredShift,
      settings: restoredSettings,
    } = backup.data;

    if (restoredProducts) setProducts(restoredProducts);
    if (restoredCategories) setCategories(restoredCategories);
    if (restoredCustomers) setCustomers(restoredCustomers);
    if (restoredIngredients) setIngredients(restoredIngredients);
    if (restoredOrders) setOrders(restoredOrders);
    if (restoredShift) setActiveShift(restoredShift);
    if (restoredSettings) setSettings(restoredSettings);

    try {
      if (restoredProducts) safeSave('omc_products', restoredProducts);
      if (restoredCategories) safeSave('omc_categories', restoredCategories);
      if (restoredCustomers) safeSave('omc_customers', restoredCustomers);
      if (restoredIngredients) safeSave('omc_ingredients', restoredIngredients);
      if (restoredOrders) safeSave('omc_orders', restoredOrders);
      if (restoredShift) safeSave('omc_shift', restoredShift);
      if (restoredSettings) safeSave('omc_settings', restoredSettings);
    } catch (e) {
      console.error('Failed to sync restored backup to localStorage', e);
    }
  };

  const activeKitchenCount = orders.filter(
    (o) => (o.kitchenStatus || 'Antre') !== 'Selesai' && o.status !== 'Dibatalkan'
  ).length;

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 text-slate-50 overflow-hidden select-none">
      {/* Top Application Header */}
      <Header
        settings={settings}
        activeShift={activeShift}
        onOpenShiftTab={() => setCurrentTab('shift')}
        onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        licenseInfo={licenseInfo}
        onOpenLicenseModal={() => setIsGlobalLicenseModalOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Main Layout: Sidebar + Dynamic View */}
      <div className="flex flex-1 overflow-hidden">
        {/* Navigation Sidebar (Desktop & Tablet) & Mobile Bottom Nav / Drawer */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={(tab) => {
            setCurrentTab(tab);
            setIsMobileMenuOpen(false);
          }}
          cartCount={cartCount}
          kitchenCount={activeKitchenCount}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onOpenMobile={() => setIsMobileMenuOpen(true)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        {/* Dynamic View Canvas: safe pb on mobile (< 768px) to prevent bottom nav bar overlap */}
        <main className="flex-1 flex flex-col overflow-hidden relative pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-0 bg-slate-900 text-slate-100">
          {currentTab === 'pos' && (
            <POSView
              products={products}
              categories={categories}
              customers={customers}
              settings={settings}
              activeShift={activeShift}
              orders={orders}
              onCartCountChange={setCartCount}
              onOrderCompleted={handleOrderCompleted}
              onAddCustomer={handleAddCustomer}
              onHoldOrderToTable={handleHoldOrderToTable}
              onMoveTable={handleMoveTable}
              onMergeTables={handleMergeTables}
              onPaySubBill={handlePaySubBill}
              onCompleteEqualSplit={handleCompleteEqualSplit}
              licenseInfo={licenseInfo}
              onOpenLicenseModal={() => setIsGlobalLicenseModalOpen(true)}
            />
          )}

          {currentTab === 'kitchen' && (
            <KitchenDisplayView
              orders={orders}
              settings={settings}
              onUpdateKitchenStatus={handleUpdateKitchenStatus}
              onToggleKitchenItemCheck={handleToggleKitchenItemCheck}
              onNavigateToPOS={() => setCurrentTab('pos')}
            />
          )}

          {currentTab === 'history' && (
            <TransactionHistory
              orders={orders}
              settings={settings}
              onCancelOrder={handleCancelOrder}
              onUpdateOrderStatus={handleUpdateOrderStatus}
            />
          )}

          {currentTab === 'products' && (
            <ProductManagement
              products={products}
              categories={categories}
              supervisorPin={settings.supervisorPin}
              ingredients={ingredients}
              onAddProduct={handleAddProduct}
              onUpdateProduct={handleUpdateProduct}
              onDeleteProduct={handleDeleteProduct}
              onAdjustStock={handleAdjustStock}
              onAddCategory={handleAddCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {currentTab === 'ingredients' && (
            <IngredientsView
              ingredients={ingredients}
              products={products}
              orders={orders}
              onAddIngredient={handleAddIngredient}
              onUpdateIngredient={handleUpdateIngredient}
              onDeleteIngredient={handleDeleteIngredient}
              onRestock={handleRestockIngredient}
            />
          )}

          {currentTab === 'shift' && (
            <ShiftManagement
              shift={activeShift}
              onAddCashEntry={handleAddCashEntry}
              onCloseShift={handleCloseShift}
              onStartNewShift={handleStartNewShift}
            />
          )}

          {currentTab === 'reports' && (
            <ReportsView
              orders={orders}
              products={products}
              customers={customers}
              ingredients={ingredients}
            />
          )}

          {currentTab === 'settings' && (
            <SettingsView
              settings={settings}
              ordersCount={orders.length}
              products={products}
              onUpdateProducts={setProducts}
              categories={categories}
              customers={customers}
              ingredients={ingredients}
              orders={orders}
              activeShift={activeShift}
              onUpdateSettings={setSettings}
              onRestoreFullDatabase={handleRestoreFullDatabase}
              licenseInfo={licenseInfo}
              onUpdateLicense={setLicenseInfo}
              theme={theme}
              onThemeChange={setTheme}
              onTestPrint={() => {
                if (orders.length > 0) {
                  setTestReceiptOrder(orders[0]);
                }
              }}
              onResetData={() => {
                localStorage.clear();
                setProducts(INITIAL_PRODUCTS);
                setCategories(INITIAL_CATEGORIES);
                setCustomers(INITIAL_CUSTOMERS);
                setIngredients(INITIAL_INGREDIENTS);
                setOrders(INITIAL_ORDERS);
                setActiveShift(INITIAL_SHIFT);
                setSettings(INITIAL_SETTINGS);
              }}
            />
          )}
        </main>
      </div>

      {/* Test Print Modal */}
      {testReceiptOrder && (
        <ReceiptModal
          order={testReceiptOrder}
          settings={settings}
          onClose={() => setTestReceiptOrder(null)}
          onNewOrder={() => setTestReceiptOrder(null)}
        />
      )}

      {/* Global License Activation Modal */}
      {isGlobalLicenseModalOpen && (
        <ActivationModal
          licenseInfo={licenseInfo}
          onUpdateLicense={setLicenseInfo}
          onClose={() => setIsGlobalLicenseModalOpen(false)}
          supervisorPin={settings.supervisorPin || '1234'}
          storeName={settings.storeName || 'Oh My Cashier'}
        />
      )}
    </div>
  );
};
