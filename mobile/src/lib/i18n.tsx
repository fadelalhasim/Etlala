import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getLocales } from 'expo-localization';
import * as Updates from 'expo-updates';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DevSettings, I18nManager, Platform } from 'react-native';
import type { Bi } from './api';
import { ERRORS, STRINGS, type StringKey } from './strings';
import { readJson, writeJson } from './storage';

export type Lang = 'ar' | 'en';

const KEY = 'language';
const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

function applyWebDirection(lang: Lang) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

/**
 * Native layout direction is fixed at startup, so changing it needs a restart.
 * Expo Go resets this setting, so restarting there would only loop.
 */
async function applyNativeDirection(lang: Lang) {
  const rtl = lang === 'ar';
  if (Platform.OS === 'web' || I18nManager.isRTL === rtl || inExpoGo) return;
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  if (__DEV__) DevSettings.reload();
  else await Updates.reloadAsync();
}

interface I18n {
  ready: boolean;
  /** False until the customer has picked a language on this device. */
  chosen: boolean;
  lang: Lang;
  rtl: boolean;
  t: (key: StringKey, vars?: Record<string, string | number>) => string;
  pick: (text: Bi) => string;
  errorText: (code: string) => string;
  setLang: (lang: Lang) => Promise<void>;
}

const Context = createContext<I18n>(null as never);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getLocales()[0]?.languageCode === 'en' ? 'en' : 'ar');
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState(false);

  useEffect(() => {
    void readJson<Lang>(KEY).then(async (stored) => {
      const initial = stored ?? lang;
      setChosen(stored !== null);
      setLangState(initial);
      applyWebDirection(initial);
      await applyNativeDirection(initial);
      setReady(true);
    });
    // Runs once at startup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLang = useCallback(async (next: Lang) => {
    await writeJson(KEY, next);
    setChosen(true);
    setLangState(next);
    applyWebDirection(next);
    await applyNativeDirection(next);
  }, []);

  const value = useMemo<I18n>(() => ({
    ready,
    chosen,
    lang,
    rtl: lang === 'ar',
    setLang,
    t: (key, vars) => Object.entries(vars ?? {}).reduce((text, [name, v]) => text.replace(`{${name}}`, String(v)), STRINGS[lang][key]),
    pick: (text) => text[lang],
    errorText: (code) => (ERRORS[code] ?? ERRORS.server_error)[lang],
  }), [ready, chosen, lang, setLang]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);
