import { ExternalLink, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, useResource, type ApiFailure } from '../api';
import { useI18n } from '../i18n';
import { Drawer, Field, Loading, PageHead, formatDate } from '../ui';

const KINDS = ['rental', 'clothing', 'kids', 'cosmetics', 'other'] as const;
const today = () => new Date().toLocaleDateString('en-CA');
const stateOf = (shop: any) => (!shop.active ? 'shopPaused' : shop.paid_until && shop.paid_until < today() ? 'shopExpired' : 'shopOpen');
const TONE = { shopOpen: 'good', shopPaused: '', shopExpired: 'bad' } as const;

function ShopEditor({ shop, onClose, onSaved }: { shop: any | null; onClose: () => void; onSaved: () => void }) {
  const { t, errorText } = useI18n();
  const [form, setForm] = useState({
    name: shop?.name ?? '', slug: shop?.slug ?? '', active: shop ? shop.active === 1 : true, paidUntil: shop?.paid_until ?? '',
    email: shop ? (shop.staff ?? '').split(', ')[0] : '', password: '', kind: 'rental',
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((old) => ({ ...old, ...patch }));
  const slug = form.slug.trim().toLowerCase();

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const paidUntil = form.paidUntil || null;
      if (shop) {
        await api(`/shops/${shop.id}`, 'PUT', { name: form.name, slug, active: form.active, paidUntil });
        if (form.password) {
          await api(`/shops/${shop.id}/staff`, 'POST', { email: form.email.trim(), password: form.password });
          setNote(t('passwordSet'));
          set({ password: '' });
          onSaved();
          return;
        }
      } else {
        await api('/shops', 'POST', { name: form.name, slug, kind: form.kind, email: form.email.trim(), password: form.password, paidUntil });
      }
      onSaved();
      onClose();
    } catch (failure) {
      setProblem((failure as ApiFailure).code);
    } finally {
      setBusy(false);
    }
  };

  const ready = form.name.trim() && slug && (shop || (form.email && form.password.length >= 10)) && (!form.password || form.password.length >= 10);
  return (
    <Drawer title={shop ? t('editShop') : t('addShop')} onClose={onClose} footer={<>
      <button className="btn primary" disabled={busy || !ready} onClick={() => save()}>{t('save')}</button>
      {problem && <span className="error" role="alert">{errorText(problem)}</span>}
      {note && <span role="status">{note}</span>}
    </>}>
      <form className="form" onSubmit={save}>
        <Field label={t('name')} wide><input className="input" required maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('slug')} hint={t('slugHint', { url: `${location.origin}/${slug || 'shop-name'}` })} wide>
          <input className="input" dir="ltr" required maxLength={30} pattern="[a-z0-9-]{3,30}" value={form.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
        </Field>
        {!shop && <Field label={t('shopKind')} hint={t('shopKindHint')} wide>
          <select className="input" value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
            {KINDS.map((kind) => <option key={kind} value={kind}>{t(`sk_${kind}`)}</option>)}
          </select>
        </Field>}
        <Field label={t('paidUntil')} hint={t('paidUntilHint')}><input className="input" type="date" value={form.paidUntil} onChange={(e) => set({ paidUntil: e.target.value })} /></Field>
        {shop && <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />{t('shopActive')}</label>}
        <Field label={t('staffEmail')} wide><input className="input" dir="ltr" type="email" autoComplete="off" value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label={shop ? t('resetPassword') : t('staffPassword')} hint={t('passwordHint')} wide>
          <input className="input" dir="ltr" type="text" autoComplete="new-password" minLength={10} value={form.password} onChange={(e) => set({ password: e.target.value })} />
        </Field>
      </form>
    </Drawer>
  );
}

export function Shops({ onManage }: { onManage: (shop: { id: string; name: string }) => void }) {
  const { t, lang } = useI18n();
  const { data, error, reload } = useResource('/shops');
  const [open, setOpen] = useState<any | null | undefined>(undefined);
  if (!data) return <Loading error={error} />;

  return (
    <>
      <PageHead title={t('shops')} hint={t('shopsHint')}>
        <button className="btn primary" onClick={() => setOpen(null)}><Plus size={16} aria-hidden />{t('addShop')}</button>
      </PageHead>
      {data.shops.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <ul className="requests">
          {data.shops.map((shop: any) => {
            const state = stateOf(shop);
            return <li key={shop.id} className="card">
              <div className="who">
                <strong>{shop.name}</strong>
                <span className={`badge ${TONE[state]}`}>{t(state)}</span>
                <a className="mono" href={`/${shop.slug}`} target="_blank" rel="noopener">/{shop.slug} <ExternalLink size={13} aria-hidden /></a>
              </div>
              <p className="hint">
                {[t('itemsCount', { n: shop.items }), shop.waiting ? t('newRequests', { n: shop.waiting }) : null, shop.staff,
                  shop.paid_until ? `${t('paidUntil')} ${formatDate(shop.paid_until, lang)}` : null].filter(Boolean).join(' · ')}
              </p>
              <div className="toolbar">
                <button className="btn primary" onClick={() => onManage(shop)}>{t('openShopPanel')}</button>
                <button className="btn" onClick={() => setOpen(shop)}>{t('edit')}</button>
              </div>
            </li>;
          })}
        </ul>
      )}
      {open !== undefined && <ShopEditor shop={open} onClose={() => setOpen(undefined)} onSaved={reload} />}
    </>
  );
}
