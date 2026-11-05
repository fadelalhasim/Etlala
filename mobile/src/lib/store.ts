/**
 * Store billing does not exist on the web, where the card gateway is used.
 * Android and iOS load store.native.ts instead of this file.
 */
export const storeBillingEnabled = false;

export async function storeLogin(_userId: string): Promise<void> {}

export async function storeLogout(): Promise<void> {}

export async function loadStorePrices(_productIds: string[]): Promise<Record<string, string>> {
  return {};
}

export async function buyFromStore(_productId: string): Promise<'purchased' | 'cancelled'> {
  throw new Error('Store billing is not available on this platform');
}
