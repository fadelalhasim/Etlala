import { Platform } from 'react-native';
import Purchases, { PRODUCT_CATEGORY, PURCHASES_ERROR_CODE, type PurchasesError, type PurchasesStoreProduct } from 'react-native-purchases';

/** These are RevenueCat's public app keys, which are safe to ship in the app. */
const API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
});

export const storeBillingEnabled = !!API_KEY;

let configured = false;
const products = new Map<string, PurchasesStoreProduct>();

/** Ties purchases to the account, so the server can tell whose purchase it is. */
export async function storeLogin(userId: string): Promise<void> {
  if (!API_KEY) return;
  if (configured) {
    await Purchases.logIn(userId);
    return;
  }
  Purchases.configure({ apiKey: API_KEY, appUserID: userId });
  configured = true;
}

export async function storeLogout(): Promise<void> {
  if (!configured) return;
  await Purchases.logOut().catch(() => {});
}

/** Returns each product's price exactly as the store shows it in the customer's country. */
export async function loadStorePrices(productIds: string[]): Promise<Record<string, string>> {
  const found = await Purchases.getProducts(productIds, PRODUCT_CATEGORY.NON_SUBSCRIPTION);
  return Object.fromEntries(found.map((product) => {
    products.set(product.identifier, product);
    return [product.identifier, product.priceString];
  }));
}

export async function buyFromStore(productId: string): Promise<'purchased' | 'cancelled'> {
  const product = products.get(productId);
  if (!product) throw new Error(`Unknown store product: ${productId}`);
  try {
    await Purchases.purchaseStoreProduct(product);
    return 'purchased';
  } catch (error) {
    if ((error as PurchasesError).code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return 'cancelled';
    throw error;
  }
}
