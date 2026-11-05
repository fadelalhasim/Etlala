import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useResource, type ApiFailure } from '../api';
import { VOCAB, useI18n } from '../i18n';
import { Drawer, Field, Loading, PageHead, Pager, StatusBadge } from '../ui';

const BLANK = {
  store_id: '', section: 'women', category: '', name_ar: '', name_en: '', brand: '', price: 0, currency: 'SAR', color: '',
  silhouette: '', length: '', formality: 3, occasions: [] as string[], modest: false, image_url: '', buy_url: '', status: 'active',
};
type Form = typeof BLANK & { id?: string };

function OccasionChips({ options, value, onChange }: { options: any[]; value: string[]; onChange: (next: string[]) => void }) {
  const { pick } = useI18n();
  return (
    <div className="chips">
      {options.map((occasion) => {
        const on = value.includes(occasion.id);
        return (
          <button
            key={occasion.id} type="button" className="chip" aria-pressed={on}
            onClick={() => onChange(on ? value.filter((id) => id !== occasion.id) : [...value, occasion.id])}
          >
            {pick(occasion)}
          </button>
        );
      })}
    </div>
  );
}

function ProductDrawer({ initial, options, onClose, onSaved }: { initial: Form; options: any; onClose: () => void; onSaved: () => void }) {
  const { t, lang, errorText, pick } = useI18n();
  const [form, setForm] = useState<Form>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const vocab = (key: string) => VOCAB[key]?.[lang] ?? key;

  const save = async () => {
    setBusy(true);
    setError(null);
    const { id, ...fields } = form;
    const body = {
      ...fields,
      price: Number(fields.price),
      formality: Number(fields.formality),
      brand: fields.brand || null,
      silhouette: fields.silhouette || null,
      length: fields.length || null,
    };
    try {
      await (id ? api(`/products/${id}`, 'PUT', body) : api('/products', 'POST', body));
      onSaved();
    } catch (failure) {
      setError((failure as ApiFailure).code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      title={form.id ? t('editProduct') : t('addProduct')}
      onClose={onClose}
      footer={<>
        <button className="btn primary" disabled={busy} onClick={save}>{t('save')}</button>
        <button className="btn" onClick={onClose}>{t('cancel')}</button>
        {error && <span className="error" role="alert">{errorText(error)}</span>}
      </>}
    >
      <div className="form">
        <Field label={t('nameAr')}><input className="input" dir="rtl" value={form.name_ar} onChange={(e) => set('name_ar', e.target.value)} /></Field>
        <Field label={t('nameEn')}><input className="input" dir="ltr" value={form.name_en} onChange={(e) => set('name_en', e.target.value)} /></Field>
        <Field label={t('store')}>
          <select className="input" value={form.store_id} onChange={(e) => set('store_id', e.target.value)}>
            <option value="" />
            {options.stores.map((store: any) => <option key={store.id} value={store.id}>{pick(store)}</option>)}
          </select>
        </Field>
        <Field label={t('brand')}><input className="input" value={form.brand ?? ''} onChange={(e) => set('brand', e.target.value)} /></Field>
        <Field label={t('price')}><input className="input" type="number" min="0" step="any" value={form.price} onChange={(e) => set('price', e.target.value as never)} /></Field>
        <Field label={t('currency')}>
          <select className="input" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
            {options.currencies.map((currency: any) => <option key={currency.code}>{currency.code}</option>)}
          </select>
        </Field>
        <Field label={t('section')}>
          <select className="input" value={form.section} onChange={(e) => set('section', e.target.value)}>
            <option value="women">{t('women')}</option><option value="men">{t('men')}</option>
          </select>
        </Field>
        <Field label={t('category')}>
          <select className="input" value={form.category} onChange={(e) => set('category', e.target.value)}>
            <option value="" />
            {options.categories.map((key: string) => <option key={key} value={key}>{vocab(key)}</option>)}
          </select>
        </Field>
        <Field label={t('color')}>
          <select className="input" value={form.color} onChange={(e) => set('color', e.target.value)}>
            <option value="" />
            {options.colors.map((color: any) => <option key={color.key} value={color.key}>{color[lang]}</option>)}
          </select>
        </Field>
        <Field label={t('silhouette')}>
          <select className="input" value={form.silhouette ?? ''} onChange={(e) => set('silhouette', e.target.value)}>
            <option value="">{t('none')}</option>
            {options.silhouettes.map((key: string) => <option key={key} value={key}>{vocab(key)}</option>)}
          </select>
        </Field>
        <Field label={t('length')}>
          <select className="input" value={form.length ?? ''} onChange={(e) => set('length', e.target.value)}>
            <option value="">{t('none')}</option>
            {options.lengths.map((key: string) => <option key={key} value={key}>{vocab(key)}</option>)}
          </select>
        </Field>
        <Field label={t('formality')}><input className="input" type="number" min="1" max="5" value={form.formality} onChange={(e) => set('formality', e.target.value as never)} /></Field>
        <div className="wide field">
          {t('occasions')}
          <OccasionChips options={options.occasions} value={form.occasions} onChange={(next) => set('occasions', next)} />
        </div>
        <label className="check wide"><input type="checkbox" checked={form.modest} onChange={(e) => set('modest', e.target.checked)} />{t('modest')}</label>
        <Field label={t('imageUrl')} wide><input className="input" dir="ltr" value={form.image_url} onChange={(e) => set('image_url', e.target.value)} /></Field>
        <Field label={t('buyUrl')} wide><input className="input" dir="ltr" value={form.buy_url} onChange={(e) => set('buy_url', e.target.value)} /></Field>
        <Field label={t('status')} wide>
          <select className="input" value={form.status} onChange={(e) => set('status', e.target.value)}>
            <option value="active">{t('active')}</option><option value="review">{t('review')}</option><option value="hidden">{t('hidden')}</option>
          </select>
        </Field>
      </div>
    </Drawer>
  );
}

export function Products({ initialStatus }: { initialStatus?: string }) {
  const { t, lang, errorText } = useI18n();
  const [filters, setFilters] = useState({ q: '', status: initialStatus ?? '', section: '', category: '', store: '' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOccasions, setBulkOccasions] = useState<string[]>([]);
  const [editing, setEditing] = useState<Form | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const query = new URLSearchParams(Object.entries({ ...filters, page: String(page) }).filter(([, value]) => value)).toString();
  const { data, error, reload } = useResource(`/products?${query}`);
  const { data: options } = useResource('/options');

  useEffect(() => setPage(1), [filters]);
  useEffect(() => setSelected([]), [query]);

  if (!options) return <Loading error={error} />;

  const filter = (key: keyof typeof filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const colorInfo = (key: string) => options.colors.find((color: any) => color.key === key);

  const bulk = async (changes: object) => {
    try {
      const result = await api('/products/bulk', 'POST', { ids: selected, ...changes });
      setNotice(result.skipped.length ? t('skippedProducts', { n: result.skipped.length }) : null);
      setSelected([]);
      setBulkOccasions([]);
      await reload();
    } catch (failure) {
      setNotice(errorText((failure as ApiFailure).code));
    }
  };

  const rows: any[] = data?.products ?? [];
  const allSelected = rows.length > 0 && rows.every((row) => selected.includes(row.id));

  return (
    <>
      <PageHead title={t('products')}>
        <button className="btn primary" onClick={() => setEditing({ ...BLANK })}><Plus size={16} aria-hidden />{t('addProduct')}</button>
      </PageHead>
      {notice && <div className="banner">{notice}</div>}
      <div className="toolbar">
        <input className="input grow" placeholder={t('search')} aria-label={t('search')} value={filters.q} onChange={(e) => filter('q', e.target.value)} />
        <select className="input" aria-label={t('status')} value={filters.status} onChange={(e) => filter('status', e.target.value)}>
          <option value="">{t('status')}: {t('all')}</option>
          <option value="active">{t('active')}</option><option value="review">{t('review')}</option><option value="hidden">{t('hidden')}</option>
        </select>
        <select className="input" aria-label={t('section')} value={filters.section} onChange={(e) => filter('section', e.target.value)}>
          <option value="">{t('section')}: {t('all')}</option><option value="women">{t('women')}</option><option value="men">{t('men')}</option>
        </select>
        <select className="input" aria-label={t('category')} value={filters.category} onChange={(e) => filter('category', e.target.value)}>
          <option value="">{t('category')}: {t('all')}</option>
          {options.categories.map((key: string) => <option key={key} value={key}>{VOCAB[key]?.[lang] ?? key}</option>)}
        </select>
      </div>
      {!data ? <Loading error={error} /> : rows.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th><input type="checkbox" aria-label={t('all')} checked={allSelected} onChange={() => setSelected(allSelected ? [] : rows.map((row) => row.id))} /></th>
                <th /><th>{t('name')}</th><th>{t('category')}</th><th>{t('color')}</th><th>{t('price')}</th><th>{t('store')}</th><th>{t('status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const color = colorInfo(row.color);
                return (
                  <tr key={row.id} className="clickable" onClick={() => setEditing({ ...BLANK, ...row, brand: row.brand ?? '', silhouette: row.silhouette ?? '', length: row.length ?? '' })}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox" aria-label={row.name_en} checked={selected.includes(row.id)}
                        onChange={() => setSelected((current) => current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id])}
                      />
                    </td>
                    <td><img className="thumb" src={row.image} alt="" loading="lazy" /></td>
                    <td>
                      <div>{lang === 'ar' ? row.name_ar : row.name_en}</div>
                      {row.review_notes && <div className="hint">{row.review_notes}</div>}
                    </td>
                    <td>{row.category ? VOCAB[row.category]?.[lang] ?? row.category : <span className="badge warn">{t('missing')}</span>}</td>
                    <td>{color ? <><span className="swatch" style={{ background: color.hex }} />{color[lang]}</> : <span className="badge warn">{t('missing')}</span>}</td>
                    <td className="num">{row.price} {row.currency}</td>
                    <td>{lang === 'ar' ? row.store_ar : row.store_en}</td>
                    <td><StatusBadge status={row.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      {selected.length > 0 && (
        <div className="bulk">
          <strong>{t('selected', { n: selected.length })}</strong>
          <OccasionChips options={options.occasions} value={bulkOccasions} onChange={setBulkOccasions} />
          <button className="btn small" disabled={bulkOccasions.length === 0} onClick={() => bulk({ occasions: bulkOccasions })}>{t('setOccasions')}</button>
          <button className="btn small" onClick={() => bulk({ status: 'active', ...(bulkOccasions.length ? { occasions: bulkOccasions } : {}) })}>{t('approve')}</button>
          <button className="btn small" onClick={() => bulk({ status: 'hidden' })}>{t('hide')}</button>
        </div>
      )}
      {editing && (
        <ProductDrawer
          initial={editing} options={options} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void reload(); }}
        />
      )}
    </>
  );
}
