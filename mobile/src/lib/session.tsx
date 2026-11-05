import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, setApiToken, type Meta, type Profile, type User } from './api';
import { useI18n, type Lang } from './i18n';
import { readJson, tokenStore, writeJson } from './storage';
import { storeLogout } from './store';

const DRAFT_KEY = 'draft_profile';
const CURRENCY_KEY = 'currency';
const PENDING_KEY = 'pending_look';

export interface PendingLook {
  occasion: string;
  budget: number;
  currency: string;
}

interface Session {
  ready: boolean;
  meta: Meta | null;
  metaError: boolean;
  user: User | null;
  /** The quiz answers of someone who has not made an account yet. */
  draft: Profile | null;
  currency: string;
  /** A look the customer asked for before signing in or topping up. */
  pendingLook: PendingLook | null;
  setPendingLook: (look: PendingLook | null) => void;
  saveProfile: (profile: Profile) => Promise<void>;
  setCurrency: (code: string) => Promise<void>;
  signedIn: (token: string, user: User) => Promise<void>;
  refresh: () => Promise<void>;
  loadMeta: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Context = createContext<Session>(null as never);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const [ready, setReady] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [localCurrency, setLocalCurrency] = useState('SAR');
  const [pendingLook, setPendingState] = useState<PendingLook | null>(null);

  // Kept on the device so the request survives the trip to the payment page.
  const setPendingLook = useCallback((look: PendingLook | null) => {
    setPendingState(look);
    void writeJson(PENDING_KEY, look);
  }, []);

  const loadMeta = useCallback(async () => {
    setMetaError(false);
    await api<Meta>('/v1/meta').then(setMeta, () => setMetaError(true));
  }, []);

  const signOut = useCallback(async () => {
    setApiToken(null);
    setUser(null);
    await tokenStore.clear();
    await storeLogout();
  }, []);

  useEffect(() => {
    void (async () => {
      const [token, savedDraft, savedCurrency, savedPending] = await Promise.all([
        tokenStore.get(), readJson<Profile>(DRAFT_KEY), readJson<string>(CURRENCY_KEY), readJson<PendingLook>(PENDING_KEY),
      ]);
      setPendingState(savedPending);
      setDraft(savedDraft);
      if (savedCurrency) setLocalCurrency(savedCurrency);
      await loadMeta();
      if (token) {
        setApiToken(token);
        await api<User>('/v1/me').then(setUser, async (error: ApiError) => {
          if (error.status === 401) await signOut();
        });
      }
      setReady(true);
    })();
  }, [loadMeta, signOut]);

  const refresh = useCallback(async () => {
    setUser(await api<User>('/v1/me'));
  }, []);

  const saveProfile = useCallback(async (profile: Profile) => {
    if (user) {
      setUser(await api<User>('/v1/me/profile', 'PUT', profile));
    } else {
      setDraft(profile);
      await writeJson(DRAFT_KEY, profile);
    }
  }, [user]);

  const setCurrency = useCallback(async (code: string) => {
    setLocalCurrency(code);
    await writeJson(CURRENCY_KEY, code);
    if (user) setUser(await api<User>('/v1/me', 'PATCH', { currency: code }));
  }, [user]);

  const signedIn = useCallback(async (token: string, next: User) => {
    setApiToken(token);
    await tokenStore.set(token);
    let current = next;
    // Quiz answers given before the account existed move to the account now.
    if (draft && !next.profile) current = await api<User>('/v1/me/profile', 'PUT', draft);
    if (draft) {
      setDraft(null);
      await writeJson(DRAFT_KEY, null);
    }
    if (next.language !== lang) current = await api<User>('/v1/me', 'PATCH', { language: lang as Lang });
    setUser(current);
  }, [draft, lang]);

  const value = useMemo<Session>(() => ({
    ready, meta, metaError, user, draft, pendingLook, setPendingLook, saveProfile, setCurrency, signedIn, refresh, loadMeta, signOut,
    currency: user?.currency ?? localCurrency,
  }), [ready, meta, metaError, user, draft, pendingLook, setPendingLook, saveProfile, setCurrency, signedIn, refresh, loadMeta, signOut, localCurrency]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useSession = () => useContext(Context);

/** Formats an amount with Latin digits, which read clearly in both languages. */
export function useMoney() {
  const { meta } = useSession();
  const { lang } = useI18n();
  return useCallback((minor: number, code: string) => {
    const currency = meta?.currencies.find((candidate) => candidate.code === code);
    const decimals = currency?.decimals ?? 2;
    const amount = minor / 10 ** decimals;
    const text = amount.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : Math.min(decimals, 2),
      maximumFractionDigits: decimals,
    });
    const symbol = currency?.symbol[lang] ?? code;
    return symbol === '$' ? `$${text}` : `${text} ${symbol}`;
  }, [meta, lang]);
}
