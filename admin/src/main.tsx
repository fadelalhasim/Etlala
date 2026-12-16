import {
  CalendarCheck, CalendarDays, CreditCard, Globe, LayoutDashboard, LogOut, Settings, Shirt, Sparkles, Store, Tags, Upload, Users,
} from 'lucide-react';
import { StrictMode, useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, setSignedOutHandler, type ApiFailure } from './api';
import { I18nProvider, useI18n } from './i18n';
import { Customers, Payments, Pricing } from './pages/Business';
import { Import, Occasions, Stores } from './pages/Catalog';
import { Overview } from './pages/Overview';
import { Products } from './pages/Products';
import { Items, Reservations, Shop } from './pages/Rentals';
import './styles.css';

const PAGES = [
  ['overview', LayoutDashboard], ['reservations', CalendarCheck], ['items', Sparkles], ['shop', Settings], ['products', Shirt], ['import', Upload], ['stores', Store], ['occasions', CalendarDays],
  ['pricing', Tags], ['customers', Users], ['payments', CreditCard],
] as const;

/** What a shop needs when it runs the website without the mobile app. */
const SITE_PAGES: string[] = ['reservations', 'items', 'shop'];

type PageKey = (typeof PAGES)[number][0];

function Login({ onDone }: { onDone: () => void }) {
  const { t, errorText, lang, setLang } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/login', 'POST', { email, password });
      onDone();
    } catch (failure) {
      setError((failure as ApiFailure).code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <h1>{t('panel')}</h1>
        <label className="field">{t('email')}
          <input className="input" dir="ltr" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">{t('password')}
          <input className="input" dir="ltr" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{errorText(error)}</p>}
        <button className="btn primary" disabled={busy}>{t('signIn')}</button>
        <button type="button" className="btn" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{t('switchLang')}</button>
      </form>
    </div>
  );
}

function App() {
  const { t, lang, setLang } = useI18n();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [siteOnly, setSiteOnly] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [page, setPage] = useState<PageKey>('overview');
  const [productStatus, setProductStatus] = useState<string | undefined>();

  const enter = () => api('/me').then((me) => {
    setSiteOnly(me.siteOnly);
    if (me.siteOnly) setPage('reservations');
    setSignedIn(true);
  }, () => setSignedIn(false));

  const countWaiting = useCallback(() => {
    // A failed check is simply tried again at the next one.
    api('/reservations/new').then(({ count }) => setWaiting(count), () => {});
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => setSignedIn(false));
    void enter();
  }, []);

  // New requests show up without reloading the page.
  useEffect(() => {
    if (!signedIn) return setWaiting(0);
    countWaiting();
    const timer = setInterval(countWaiting, 30_000);
    window.addEventListener('focus', countWaiting);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', countWaiting);
    };
  }, [signedIn, countWaiting]);

  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${t('panel')}` : t('panel');
  }, [waiting, t]);

  if (signedIn === null) return null;
  if (!signedIn) return <Login onDone={enter} />;

  const go = (next: string, status?: string) => {
    setProductStatus(status);
    setPage(next as PageKey);
  };

  return (
    <div className="shell">
      <nav className="sidebar" aria-label={t('panel')}>
        <div className="brand">{t('panel')}</div>
        {PAGES.filter(([key]) => !siteOnly || SITE_PAGES.includes(key)).map(([key, Icon]) => (
          <button key={key} className={`nav${page === key ? ' active' : ''}`} aria-current={page === key ? 'page' : undefined} onClick={() => go(key)}>
            <Icon size={18} aria-hidden />{t(key)}
            {key === 'reservations' && waiting > 0 && <span className="count" aria-label={t('waiting', { n: waiting })}>{waiting}</span>}
          </button>
        ))}
        <div className="spacer" />
        <button className="nav" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><Globe size={18} aria-hidden />{t('switchLang')}</button>
        <button className="nav" onClick={() => api('/logout', 'POST').then(() => setSignedIn(false))}><LogOut size={18} aria-hidden />{t('signOut')}</button>
      </nav>
      <main className="main">
        {page === 'overview' && <Overview go={go} />}
        {page === 'products' && <Products key={productStatus ?? ''} initialStatus={productStatus} />}
        {page === 'reservations' && <Reservations waiting={waiting} onChange={countWaiting} />}
        {page === 'items' && <Items />}
        {page === 'shop' && <Shop />}
        {page === 'import' && <Import />}
        {page === 'stores' && <Stores />}
        {page === 'occasions' && <Occasions />}
        {page === 'pricing' && <Pricing />}
        {page === 'customers' && <Customers />}
        {page === 'payments' && <Payments />}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
