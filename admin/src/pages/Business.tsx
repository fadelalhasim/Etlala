import { useEffect, useState } from 'react';
import { api, useResource, type ApiFailure } from '../api';
import { useI18n } from '../i18n';
import { Drawer, Field, Loading, PageHead, Pager, StatusBadge, formatDate } from '../ui';

export function Pricing() {
  const { t, lang, errorText, pick } = useI18n();
  const packs = useResource('/packs');
  const currencies = useResource('/currencies');
  const settings = useResource('/settings');
  const [editing, setEditing] = useState<any>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [free, setFree] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settings.data) setFree(settings.data.free_credits);
  }, [settings.data]);

  if (!packs.data || !currencies.data || !settings.data) return <Loading error={packs.error} />;

  const set = (key: string, value: unknown) => setEditing((current: any) => ({ ...current, [key]: value }));
  const savePack = async () => {
    const { id, name_ar, name_en, credits, active, store_product_id, prices } = editing;
    const numeric = Object.fromEntries(
      Object.entries(prices).filter(([, value]) => Number(value) > 0).map(([code, value]) => [code, Number(value)]),
    );
    try {
      await api(`/packs/${id}`, 'PUT', {
        name_ar, name_en, credits: Number(credits), active: Boolean(active), store_product_id: store_product_id || null, prices: numeric,
      });
      setEditing(null);
      setFailure(null);
      await packs.reload();
    } catch (problem) {
      setFailure((problem as ApiFailure).code);
    }
  };

  const saveRate = async (currency: any, changes: object) => {
    await api(`/currencies/${currency.code}`, 'PUT', { usd_rate: currency.usd_rate, active: Boolean(currency.active), ...changes });
    await currencies.reload();
  };

  const saveFree = async () => {
    await api('/settings', 'PUT', { free_credits: Number(free) });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const mock = settings.data.payment_provider === 'mock';
  return (
    <>
      <PageHead title={t('pricing')} />
      {mock && <div className="banner">{t('gateway')}: {t('gatewayMock')}</div>}
      <div className={`banner${settings.data.store_billing ? ' good' : ''}`}>{t(settings.data.store_billing ? 'storeBillingOn' : 'storeBillingOff')}</div>
      <div className="card">
        <h2>{t('packs')}</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('name')}</th><th>{t('credits')}</th><th>SAR</th><th>AED</th><th>KWD</th><th>{t('status')}</th><th /></tr></thead>
            <tbody>
              {packs.data.packs.map((pack: any) => (
                <tr key={pack.id}>
                  <td>{pick(pack)}</td><td className="num">{pack.credits}</td>
                  <td className="num">{pack.prices.SAR}</td><td className="num">{pack.prices.AED}</td><td className="num">{pack.prices.KWD}</td>
                  <td><span className={`badge ${pack.active ? 'good' : ''}`}>{pack.active ? t('active') : t('hidden')}</span></td>
                  <td><button className="btn small" onClick={() => { setFailure(null); setEditing(pack); }}>{t('edit')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>{t('freeCredits')}</h2>
        <div className="toolbar">
          <input className="input" aria-label={t('freeCredits')} type="number" min="0" max="100" value={free ?? 0} onChange={(e) => setFree(Number(e.target.value))} />
          <button className="btn primary" onClick={saveFree}>{t('save')}</button>
          {saved && <span role="status">{t('saved')}</span>}
        </div>
      </div>
      <div className="card">
        <h2>{t('currencies')}</h2>
        <p className="hint" style={{ marginBottom: 12 }}>{t('rateHint')}</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('currency')}</th><th>{t('rate')}</th><th>{t('active')}</th><th>{t('date')}</th></tr></thead>
            <tbody>
              {currencies.data.currencies.map((currency: any) => (
                <tr key={currency.code}>
                  <td>{currency.code} · {lang === 'ar' ? currency.name_ar : currency.name_en}</td>
                  <td>
                    <input
                      key={currency.usd_rate} className="input" style={{ maxWidth: 120 }} type="number" step="any" min="0" defaultValue={currency.usd_rate}
                      aria-label={`${t('rate')} ${currency.code}`}
                      onBlur={(e) => {
                        const value = Number(e.target.value);
                        if (value > 0 && value !== currency.usd_rate) void saveRate(currency, { usd_rate: value });
                      }}
                    />
                  </td>
                  <td><input type="checkbox" aria-label={`${t('active')} ${currency.code}`} checked={Boolean(currency.active)} onChange={(e) => saveRate(currency, { active: e.target.checked })} /></td>
                  <td>{formatDate(currency.updated_at, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {editing && (
        <Drawer
          title={pick(editing)}
          onClose={() => setEditing(null)}
          footer={<>
            <button className="btn primary" onClick={savePack}>{t('save')}</button>
            <button className="btn" onClick={() => setEditing(null)}>{t('cancel')}</button>
            {failure && <span className="error" role="alert">{errorText(failure)}</span>}
          </>}
        >
          <div className="form">
            <Field label={t('nameAr')}><input className="input" dir="rtl" value={editing.name_ar} onChange={(e) => set('name_ar', e.target.value)} /></Field>
            <Field label={t('nameEn')}><input className="input" dir="ltr" value={editing.name_en} onChange={(e) => set('name_en', e.target.value)} /></Field>
            <Field label={t('credits')}><input className="input" type="number" min="1" value={editing.credits} onChange={(e) => set('credits', e.target.value)} /></Field>
            <Field label={t('storeProduct')} hint={t('storeProductHint')}><input className="input" dir="ltr" value={editing.store_product_id ?? ''} onChange={(e) => set('store_product_id', e.target.value)} /></Field>
            {currencies.data.currencies.map((currency: any) => (
              <Field key={currency.code} label={`${t('price')} ${currency.code}`}>
                <input
                  className="input" type="number" min="0" step="any" value={editing.prices[currency.code] ?? ''}
                  onChange={(e) => set('prices', { ...editing.prices, [currency.code]: e.target.value })}
                />
              </Field>
            ))}
            <label className="check wide"><input type="checkbox" checked={Boolean(editing.active)} onChange={(e) => set('active', e.target.checked)} />{t('active')}</label>
          </div>
        </Drawer>
      )}
    </>
  );
}

export function Customers() {
  const { t, lang } = useI18n();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useResource(`/users?q=${encodeURIComponent(q)}&page=${page}`);

  const grant = async (id: string) => {
    const value = window.prompt(t('grantPrompt'));
    const delta = Number(value);
    if (!value || !Number.isInteger(delta) || delta === 0) return;
    await api(`/users/${id}/credits`, 'POST', { delta });
    await reload();
  };

  return (
    <>
      <PageHead title={t('customers')} />
      <div className="toolbar">
        <input className="input grow" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {!data ? <Loading error={error} /> : data.users.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('email')}</th><th>{t('name')}</th><th>{t('credits')}</th><th>{t('looks')}</th><th>{t('currency')}</th><th>{t('joined')}</th><th /></tr></thead>
            <tbody>
              {data.users.map((user: any) => (
                <tr key={user.id}>
                  <td><span className="mono">{user.email}</span></td><td>{user.name}</td><td className="num">{user.credits}</td><td className="num">{user.looks}</td>
                  <td>{user.currency}</td><td>{formatDate(user.created_at, lang)}</td>
                  <td><button className="btn small" onClick={() => grant(user.id)}>{t('grant')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
    </>
  );
}

export function Payments() {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error } = useResource(`/payments?page=${page}${status ? `&status=${status}` : ''}`);

  return (
    <>
      <PageHead title={t('payments')} />
      <div className="toolbar">
        <select className="input" aria-label={t('status')} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">{t('status')}: {t('all')}</option>
          {(['paid', 'pending', 'failed', 'mismatch', 'refunded'] as const).map((key) => <option key={key} value={key}>{t(key)}</option>)}
        </select>
      </div>
      {!data ? <Loading error={error} /> : data.payments.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('date')}</th><th>{t('customer')}</th><th>{t('amount')}</th><th>{t('credits')}</th><th>{t('status')}</th><th>{t('reference')}</th></tr></thead>
            <tbody>
              {data.payments.map((payment: any) => (
                <tr key={payment.id}>
                  <td>{formatDate(payment.created_at, lang)}</td>
                  <td>{payment.email ? <span className="mono">{payment.email}</span> : t('deleted')}</td>
                  <td className="num">{payment.amount} {payment.currency}</td><td className="num">{payment.credits}</td>
                  <td><StatusBadge status={payment.status} /> {payment.is_sandbox === 1 && <span className="badge">{t('sandbox')}</span>}</td><td className="mono">{payment.provider_ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
    </>
  );
}
