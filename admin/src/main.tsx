import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/amiri/arabic-700.css';
import '@fontsource/reem-kufi/arabic-700.css';
import {
  ArrowRight, Building2, CalendarCheck, CalendarDays, CreditCard, Globe, LayoutDashboard, LogOut, Settings, Shirt, Sparkles, Store, Tags, Upload, Users,
} from 'lucide-react';
import { StrictMode, useCallback, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { api, pickShop, setSignedOutHandler, type ApiFailure } from './api';
import { I18nProvider, useI18n } from './i18n';
import { Customers, Payments, Pricing } from './pages/Business';
import { Import, Occasions, Stores } from './pages/Catalog';
import { Overview } from './pages/Overview';
import { Products } from './pages/Products';
import { Items, Reservations, Shop } from './pages/Rentals';
import { Shops } from './pages/Shops';
import './styles.css';

const PAGES = [
  ['shops', Building2], ['overview', LayoutDashboard], ['reservations', CalendarCheck], ['items', Sparkles], ['shop', Settings], ['products', Shirt], ['import', Upload], ['stores', Store], ['occasions', CalendarDays],
  ['pricing', Tags], ['customers', Users], ['payments', CreditCard],
] as const;

/** A shop's own pages. The owner sees them after picking a shop. */
const SHOP_PAGES: string[] = ['reservations', 'items', 'shop'];
/** The mobile app's pages, for the owner when the app runs too. */
const APP_PAGES: string[] = ['overview', 'products', 'import', 'stores', 'occasions', 'pricing', 'customers', 'payments'];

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

interface Me {
  owner: boolean;
  siteOnly: boolean;
  shop: { id: string; name: string; slug: string; open: boolean } | null;
}

function App() {
  const { t, lang, setLang } = useI18n();
  const [me, setMe] = useState<Me | null | false>(null);
  const [picked, setPicked] = useState<{ id: string; name: string; slug?: string } | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [page, setPage] = useState<PageKey>('reservations');
  const [productStatus, setProductStatus] = useState<string | undefined>();

  const enter = () => api<Me>('/me').then((next) => {
    setMe(next);
    setPage(next.owner ? 'shops' : 'reservations');
  }, () => setMe(false));

  /** The shop being worked on: the staff member's own, or the one the owner opened. */
  const shop = me ? (me.owner ? picked : me.shop) : null;

  const countWaiting = useCallback(() => {
    if (!shop) return setWaiting(0);
    // A failed check is simply tried again at the next one.
    api('/reservations/new').then(({ count }) => setWaiting(count), () => {});
  }, [shop?.id]);

  useEffect(() => {
    setSignedOutHandler(() => setMe(false));
    void enter();
  }, []);

  // New requests show up without reloading the page.
  useEffect(() => {
    if (!me) return setWaiting(0);
    countWaiting();
    const timer = setInterval(countWaiting, 30_000);
    window.addEventListener('focus', countWaiting);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', countWaiting);
    };
  }, [me, countWaiting]);

  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${t('panel')}` : t('panel');
  }, [waiting, t]);

  if (me === null) return null;
  if (!me) return <Login onDone={enter} />;

  const go = (next: string, status?: string) => {
    setProductStatus(status);
    setPage(next as PageKey);
  };
  const manage = (next: { id: string; name: string } | null) => {
    pickShop(next?.id ?? '');
    setPicked(next);
    go(next ? 'reservations' : 'shops');
  };
  const visible = PAGES.filter(([key]) => {
    if (SHOP_PAGES.includes(key)) return !!shop;
    if (key === 'shops') return me.owner;
    return me.owner && !me.siteOnly && APP_PAGES.includes(key);
  });

  return (
    <div className="shell">
      <nav className="sidebar" aria-label={t('panel')}>
        <div className="brand">{me.owner ? t('panel') : me.shop?.name}</div>
        {me.owner && picked && (
          <button className="nav picked" onClick={() => manage(null)}><ArrowRight className="flip" size={18} aria-hidden />{picked.name}</button>
        )}
        {visible.map(([key, Icon]) => (
          <button key={key} className={`nav${page === key ? ' active' : ''}`} aria-current={page === key ? 'page' : undefined} onClick={() => go(key)}>
            <Icon size={18} aria-hidden />{t(key)}
            {key === 'reservations' && waiting > 0 && <span className="count" aria-label={t('waiting', { n: waiting })}>{waiting}</span>}
          </button>
        ))}
        <div className="spacer" />
        <button className="nav" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}><Globe size={18} aria-hidden />{t('switchLang')}</button>
        <button className="nav" onClick={() => api('/logout', 'POST').then(() => { manage(null); setMe(false); })}><LogOut size={18} aria-hidden />{t('signOut')}</button>
      </nav>
      <main className="main" key={shop?.id ?? 'platform'}>
        {!me.owner && me.shop && !me.shop.open && <p className="banner" role="status">{t('closedNotice')}</p>}
        {page === 'shops' && <Shops onManage={manage} />}
        {page === 'overview' && <Overview go={go} />}
        {page === 'products' && <Products key={productStatus ?? ''} initialStatus={productStatus} />}
        {page === 'reservations' && shop && <Reservations waiting={waiting} onChange={countWaiting} />}
        {page === 'items' && shop && <Items />}
        {page === 'shop' && shop && <Shop />}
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
