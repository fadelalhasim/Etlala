import Constants from 'expo-constants';
import { Platform } from 'react-native';

export interface Bi { ar: string; en: string }

export interface Profile {
  section: 'women' | 'men';
  skinDepth: number;
  undertone: 'warm' | 'cool' | 'neutral';
  bodyShape: string;
  heightCm: number;
  weightKg: number;
  modest: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  language: 'ar' | 'en';
  currency: string;
  credits: number;
  profile: Profile | null;
}

export interface CurrencyInfo {
  code: string;
  decimals: number;
  symbol: Bi;
  name: Bi;
  budgetPresets: number[];
}

export interface Meta {
  occasions: { id: string; name: Bi }[];
  currencies: CurrencyInfo[];
  bodyShapes: Record<'women' | 'men', string[]>;
}

export interface LookProduct {
  productId: string;
  name: Bi;
  brand: string | null;
  store: Bi;
  color: string;
  priceMinor: number;
  image: string;
  buyUrl: string;
  available: boolean;
}

export interface LookItem extends LookProduct {
  slot: string;
  alternatives: LookProduct[];
}

export interface Look {
  id: string;
  occasion: { id: string; name: Bi };
  currency: string;
  budgetMinor: number;
  totalMinor: number;
  sizeHint: string | null;
  reasons: ({ key: string } & Bi)[];
  saved: boolean;
  createdAt: string;
  items: LookItem[];
}

export interface Pack {
  id: string;
  name: Bi;
  credits: number;
  amountMinor: number;
  storeProductId: string | null;
}

export class ApiError extends Error {
  code: string;
  status: number;
  data: Record<string, unknown>;

  constructor(code: string, status: number, data: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

/** During development a phone reaches the server through the computer's address. */
function defaultBaseUrl() {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return Platform.OS !== 'web' && host ? `http://${host}:4000` : 'http://localhost:4000';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? defaultBaseUrl();

let token: string | null = null;
export const setApiToken = (value: string | null) => {
  token = value;
};

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('network', 0);
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error ?? 'server_error', response.status, data ?? {});
  return data as T;
}
