import { Download, Plus, RefreshCw, Upload } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, useResource, type ApiFailure } from '../api';
import { useI18n } from '../i18n';
import { Drawer, Field, Loading, PageHead, formatDate } from '../ui';

const TEMPLATE = `external_id,name_ar,name_en,brand,section,category,price,currency,color,silhouette,length,formality,occasions,modest,image_url,buy_url
SKU-1,فستان لف,Wrap dress,Brand,women,dress,420,SAR,navy,wrap,midi,3,work|gathering,false,https://store.example/image.jpg,https://store.example/product
`;

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob(['﻿', TEMPLATE], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'products-template.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export function Import() {
  const { t, lang, errorText, pick } = useI18n();
  const { data: options } = useResource('/options');
  const { data: runs, reload } = useResource('/import-runs');
  const [storeId, setStoreId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [hideMissing, setHideMissing] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return setError('file_required');
    setBusy(true);
    setError(null);
    setReport(null);
    // Text fields go first so the server has them when the file arrives.
    const body = new FormData();
    body.append('storeId', storeId);
    body.append('hideMissing', String(hideMissing));
    body.append('file', file);
    try {
      setReport(await api('/import', 'POST', body));
      await reload();
    } catch (failure) {
      setError((failure as ApiFailure).code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title={t('importTitle')} hint={t('importHint')}>
        <button className="btn" onClick={downloadTemplate}><Download size={16} aria-hidden />{t('downloadTemplate')}</button>
      </PageHead>
      <form className="card" onSubmit={submit}>
        <div className="form">
          <Field label={t('store')}>
            <select className="input" required value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              <option value="" />
              {options?.stores.map((store: any) => <option key={store.id} value={store.id}>{pick(store)}</option>)}
            </select>
          </Field>
          <Field label={t('file')}>
            <input className="input" type="file" accept=".csv,.tsv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <label className="check wide"><input type="checkbox" checked={hideMissing} onChange={(e) => setHideMissing(e.target.checked)} />{t('hideMissing')}</label>
          <p className="hint wide">{t('importNote')}</p>
          <div className="wide toolbar">
            <button className="btn primary" disabled={busy}><Upload size={16} aria-hidden />{t('runImport')}</button>
            {error && <span className="error" role="alert">{errorText(error)}</span>}
          </div>
        </div>
      </form>
      {report && (
        <div className="card">
          <h2>{t('importDone')}</h2>
          <div className="grid tiles">
            {([['created', report.created], ['updated', report.updated], ['inReview', report.inReview], ['hiddenCount', report.hidden]] as const).map(([key, value]) => (
              <div className="tile" key={key}><div className="label">{t(key)}</div><div className="value">{value}</div></div>
            ))}
          </div>
          {report.errors.length > 0 && (
            <>
              <h2>{t('errors')}</h2>
              <table><tbody>
                {report.errors.slice(0, 50).map((item: any) => <tr key={item.row}><td className="num">{t('row')} {item.row}</td><td className="mono">{item.reason}</td></tr>)}
              </tbody></table>
            </>
          )}
        </div>
      )}
      {runs && runs.runs.length > 0 && (
        <div className="card">
          <h2>{t('history')}</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('date')}</th><th>{t('store')}</th><th>{t('file')}</th><th>{t('created')}</th><th>{t('updated')}</th><th>{t('inReview')}</th><th>{t('errors')}</th></tr></thead>
              <tbody>
                {runs.runs.map((run: any) => (
                  <tr key={run.id}>
                    <td>{formatDate(run.created_at, lang)}</td><td>{lang === 'ar' ? run.store_ar : run.store_en}</td><td className="mono">{run.source}</td>
                    <td className="num">{run.created}</td><td className="num">{run.updated}</td><td className="num">{run.in_review}</td><td className="num">{run.errors.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

export function Stores() {
  const { t, errorText, pick } = useI18n();
  const { data, error, reload } = useResource('/stores');
  const [editing, setEditing] = useState<any>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!data) return <Loading error={error} />;

  const set = (key: string, value: unknown) => setEditing((current: any) => ({ ...current, [key]: value }));
  const save = async () => {
    const { id, name_ar, name_en, website, affiliate_template, feed_url, active } = editing;
    const body = { name_ar, name_en, website: website || null, affiliate_template: affiliate_template || null, feed_url: feed_url || null, active: Boolean(active) };
    try {
      await (id ? api(`/stores/${id}`, 'PUT', body) : api('/stores', 'POST', body));
      setEditing(null);
      setFailure(null);
      await reload();
    } catch (problem) {
      setFailure((problem as ApiFailure).code);
    }
  };
  const sync = async (id: string) => {
    setNotice(null);
    try {
      const report = await api(`/stores/${id}/sync`, 'POST');
      setNotice(`${t('importDone')}: ${t('created')} ${report.created}, ${t('updated')} ${report.updated}, ${t('inReview')} ${report.inReview}`);
      await reload();
    } catch (problem) {
      setNotice(errorText((problem as ApiFailure).code));
    }
  };

  return (
    <>
      <PageHead title={t('stores')}>
        <button className="btn primary" onClick={() => { setFailure(null); setEditing({ name_ar: '', name_en: '', active: 1 }); }}><Plus size={16} aria-hidden />{t('addStore')}</button>
      </PageHead>
      {notice && <div className="banner">{notice}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('name')}</th><th>{t('productsCount')}</th><th>{t('clicks')}</th><th>{t('affiliate')}</th><th>{t('status')}</th><th /></tr></thead>
          <tbody>
            {data.stores.map((store: any) => (
              <tr key={store.id}>
                <td>{pick(store)} {store.is_demo === 1 && <span className="badge warn">{t('demo')}</span>}</td>
                <td className="num">{store.products}</td>
                <td className="num">{store.clicks}</td>
                <td>{store.affiliate_template ? t('yes') : t('no')}</td>
                <td><span className={`badge ${store.active ? 'good' : ''}`}>{store.active ? t('active') : t('hidden')}</span></td>
                <td>
                  <div className="toolbar" style={{ margin: 0, flexWrap: 'nowrap' }}>
                    <button className="btn small" onClick={() => { setFailure(null); setEditing(store); }}>{t('edit')}</button>
                    {store.feed_url && <button className="btn small" onClick={() => sync(store.id)}><RefreshCw size={14} aria-hidden />{t('syncNow')}</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <Drawer
          title={editing.id ? t('editStore') : t('addStore')}
          onClose={() => setEditing(null)}
          footer={<>
            <button className="btn primary" onClick={save}>{t('save')}</button>
            <button className="btn" onClick={() => setEditing(null)}>{t('cancel')}</button>
            {failure && <span className="error" role="alert">{errorText(failure)}</span>}
          </>}
        >
          <div className="form">
            <Field label={t('nameAr')}><input className="input" dir="rtl" value={editing.name_ar} onChange={(e) => set('name_ar', e.target.value)} /></Field>
            <Field label={t('nameEn')}><input className="input" dir="ltr" value={editing.name_en} onChange={(e) => set('name_en', e.target.value)} /></Field>
            <Field label={t('website')} wide><input className="input" dir="ltr" value={editing.website ?? ''} onChange={(e) => set('website', e.target.value)} /></Field>
            <Field label={t('affiliate')} hint={t('affiliateHint')} wide><input className="input" dir="ltr" value={editing.affiliate_template ?? ''} onChange={(e) => set('affiliate_template', e.target.value)} /></Field>
            <Field label={t('feedUrl')} wide><input className="input" dir="ltr" value={editing.feed_url ?? ''} onChange={(e) => set('feed_url', e.target.value)} /></Field>
            <label className="check wide"><input type="checkbox" checked={Boolean(editing.active)} onChange={(e) => set('active', e.target.checked)} />{t('active')}</label>
          </div>
        </Drawer>
      )}
    </>
  );
}

export function Occasions() {
  const { t, errorText } = useI18n();
  const { data, error, reload } = useResource('/occasions');
  const [editing, setEditing] = useState<any>(null);
  const [failure, setFailure] = useState<string | null>(null);
  if (!data) return <Loading error={error} />;

  const set = (key: string, value: unknown) => setEditing((current: any) => ({ ...current, [key]: value }));
  const save = async () => {
    const body = { name_ar: editing.name_ar, name_en: editing.name_en, sort: Number(editing.sort), active: Boolean(editing.active) };
    try {
      await (editing.isNew ? api('/occasions', 'POST', { ...body, id: editing.id }) : api(`/occasions/${editing.id}`, 'PUT', body));
      setEditing(null);
      setFailure(null);
      await reload();
    } catch (problem) {
      setFailure((problem as ApiFailure).code);
    }
  };

  return (
    <>
      <PageHead title={t('occasions')} hint={t('occasionHint')}>
        <button className="btn primary" onClick={() => { setFailure(null); setEditing({ isNew: true, id: '', name_ar: '', name_en: '', sort: data.occasions.length, active: 0 }); }}>
          <Plus size={16} aria-hidden />{t('addOccasion')}
        </button>
      </PageHead>
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('nameAr')}</th><th>{t('nameEn')}</th><th>{t('order')}</th><th>{t('status')}</th><th /></tr></thead>
          <tbody>
            {data.occasions.map((occasion: any) => (
              <tr key={occasion.id}>
                <td>{occasion.name_ar}</td><td dir="ltr" style={{ textAlign: 'start' }}>{occasion.name_en}</td><td className="num">{occasion.sort}</td>
                <td><span className={`badge ${occasion.active ? 'good' : ''}`}>{occasion.active ? t('active') : t('hidden')}</span></td>
                <td><button className="btn small" onClick={() => { setFailure(null); setEditing(occasion); }}>{t('edit')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <Drawer
          title={editing.isNew ? t('addOccasion') : t('edit')}
          onClose={() => setEditing(null)}
          footer={<>
            <button className="btn primary" onClick={save}>{t('save')}</button>
            <button className="btn" onClick={() => setEditing(null)}>{t('cancel')}</button>
            {failure && <span className="error" role="alert">{errorText(failure)}</span>}
          </>}
        >
          <div className="form">
            {editing.isNew && <Field label={t('occasionId')} wide><input className="input" dir="ltr" value={editing.id} onChange={(e) => set('id', e.target.value)} /></Field>}
            <Field label={t('nameAr')}><input className="input" dir="rtl" value={editing.name_ar} onChange={(e) => set('name_ar', e.target.value)} /></Field>
            <Field label={t('nameEn')}><input className="input" dir="ltr" value={editing.name_en} onChange={(e) => set('name_en', e.target.value)} /></Field>
            <Field label={t('order')}><input className="input" type="number" value={editing.sort} onChange={(e) => set('sort', e.target.value)} /></Field>
            <label className="check wide"><input type="checkbox" checked={Boolean(editing.active)} onChange={(e) => set('active', e.target.checked)} />{t('active')}</label>
          </div>
        </Drawer>
      )}
    </>
  );
}
