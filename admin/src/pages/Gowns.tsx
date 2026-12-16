import { MessageCircle, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useResource } from '../api';
import { useI18n } from '../i18n';
import { Loading, PageHead, formatDate } from '../ui';

/** WhatsApp needs the country code. Older requests without one can only be called. */
function chatLink(phone: string, text: string) {
  const digits = phone.replace(/[^+\d]/g, '').replace(/^00/, '+');
  return digits.startsWith('+') ? `https://wa.me/${digits.slice(1)}?text=${encodeURIComponent(text)}` : null;
}

export function Fittings({ waiting, onChange }: { waiting: number; onChange: () => void }) {
  const { t, lang, pick } = useI18n();
  const { data, error, reload } = useResource('/fittings');
  useEffect(() => {
    void reload();
  }, [waiting, reload]);
  if (!data) return <Loading error={error} />;

  const noted = data.fittings.some((row: any) => row.note);
  const setStatus = async (id: string, status: string) => {
    await api(`/fittings/${id}`, 'PUT', { status });
    await reload();
    onChange();
  };
  const remove = async (id: string) => {
    if (!window.confirm(t('confirmDeleteFitting'))) return;
    await api(`/fittings/${id}`, 'DELETE');
    await reload();
    onChange();
  };

  return (
    <>
      <PageHead title={t('fittings')} hint={t('fittingsHint')} />
      {data.fittings.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('date')}</th><th>{t('name')}</th><th>{t('phone')}</th><th>{t('gown')}</th><th>{t('eventDate')}</th>{noted && <th>{t('note')}</th>}<th>{t('status')}</th><th /></tr></thead>
            <tbody>
              {data.fittings.map((row: any) => {
                const chat = chatLink(row.phone, t('whatsappHello').replace('{name}', row.name).replace('{gown}', pick(row)));
                return <tr key={row.id}>
                  <td>{formatDate(row.created_at, lang)}</td>
                  <td>{row.name}</td>
                  <td><a className="mono" href={`tel:${row.phone.replace(/[^+\d]/g, '')}`}>{row.phone}</a>
                    {chat && <div><a className="btn small" style={{ marginTop: 6 }} href={chat} target="_blank" rel="noopener"><MessageCircle size={15} aria-hidden />{t('whatsapp')}</a></div>}</td>
                  <td>
                    <a href={`/?gown=${row.gown_id}`} target="_blank" rel="noopener" title={t('seeGown')}>{pick(row)}</a>
                    <div className="hint">{[row.color, row.fabric, row.veil === 1 ? t('withVeil') : null].filter(Boolean).join('، ')}</div>
                  </td>
                  <td>{formatDate(row.event_date, lang)}</td>
                  {noted && <td>{row.note}</td>}
                  <td>
                    <select className="input" aria-label={t('status')} value={row.status} onChange={(e) => setStatus(row.id, e.target.value)}>
                      <option value="new">{t('fittingNew')}</option>
                      <option value="contacted">{t('fittingContacted')}</option>
                      <option value="done">{t('fittingDone')}</option>
                    </select>
                  </td>
                  <td><button className="btn small danger" aria-label={t('deleteFitting')} onClick={() => remove(row.id)}><Trash2 size={15} aria-hidden /></button></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function GownRow({ gown, currencies, onSaved }: { gown: any; currencies: string[]; onSaved: () => void }) {
  const { t, pick } = useI18n();
  const [price, setPrice] = useState(gown.price === null ? '' : String(gown.price));
  const [currency, setCurrency] = useState(gown.currency ?? 'USD');
  const [saved, setSaved] = useState(false);

  const save = async (visible: boolean) => {
    const amount = Number(price);
    await api(`/gowns/${gown.id}`, 'PUT', amount > 0 ? { price: amount, currency, visible } : { price: null, currency: null, visible });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    onSaved();
  };

  return (
    <tr>
      <td>{pick(gown)}</td>
      <td>{t(`collection_${gown.collection}` as 'collection_wedding')}</td>
      <td>
        <div className="toolbar" style={{ margin: 0, flexWrap: 'nowrap' }}>
          <input className="input" style={{ maxWidth: 120, minWidth: 90 }} type="number" min="0" step="any" aria-label={t('price')} value={price} onChange={(e) => setPrice(e.target.value)} />
          <select className="input" style={{ minWidth: 80 }} aria-label={t('currency')} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((code) => <option key={code}>{code}</option>)}
          </select>
          <button className="btn small" onClick={() => save(gown.visible === 1)}>{t('save')}</button>
          {saved && <span role="status">{t('saved')}</span>}
        </div>
      </td>
      <td><input type="checkbox" aria-label={`${t('active')} ${pick(gown)}`} checked={gown.visible === 1} onChange={(e) => save(e.target.checked)} /></td>
    </tr>
  );
}

export function Gowns() {
  const { t } = useI18n();
  const { data, error, reload } = useResource('/gowns');
  const { data: options } = useResource('/options');
  if (!data || !options) return <Loading error={error} />;
  return (
    <>
      <PageHead title={t('gowns')} hint={t('gownsHint')} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>{t('name')}</th><th>{t('collection')}</th><th>{t('price')}</th><th>{t('active')}</th></tr></thead>
          <tbody>
            {data.gowns.map((gown: any) => (
              <GownRow key={gown.id} gown={gown} currencies={options.currencies.map((row: any) => row.code)} onSaved={reload} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
