import { Film, ImagePlus, Images, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { api, useResource, type ApiFailure } from '../api';
import { framesFromPhotos, framesFromVideo } from '../frames';
import { useI18n } from '../i18n';
import { Drawer, Field, Loading, PageHead, formatDate } from '../ui';

const STATUSES = ['new', 'contacted', 'confirmed', 'done', 'cancelled'] as const;
const FONTS = ['ruqaa', 'naskh', 'kufi'] as const;
const FONT_FAMILY = { ruqaa: "'Aref Ruqaa', serif", naskh: "'Amiri', serif", kufi: "'Reem Kufi', sans-serif" };
const SWATCHES = ['#2a2320', '#5b2a3c', '#1f4e5f', '#2f5d3a', '#6a3d9a', '#8a3b12', '#1d3557', '#9b2242'];

/** WCAG contrast of white writing on this color. The server refuses less than 4.5. */
function contrastWithWhite(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return 1.05 / (light + 0.05);
}

/** A logo of at most 512 pixels, as PNG, so it stays small and keeps its clear background. */
async function smallPng(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('not_a_png');
  });
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('not_a_png'))), 'image/png'));
}

/** WhatsApp needs the country code. Numbers without one can only be called. */
function chatLink(phone: string, text: string) {
  const digits = phone.replace(/[^+\d]/g, '').replace(/^00/, '+');
  return digits.startsWith('+') ? `https://wa.me/${digits.slice(1)}?text=${encodeURIComponent(text)}` : null;
}

/** Turns through pictures as the pointer drags across, like the website does. */
export function Spin({ sources, label }: { sources: string[]; label: string }) {
  const [index, setIndex] = useState(0);
  const drag = useRef<{ x: number; at: number } | null>(null);
  useEffect(() => setIndex(0), [sources]);
  if (!sources.length) return null;
  const move = (event: PointerEvent) => {
    if (!drag.current) return;
    const step = Math.round((event.clientX - drag.current.x) / 10);
    setIndex((((drag.current.at - step) % sources.length) + sources.length) % sources.length);
  };
  return (
    <div className="spin" role="img" aria-label={label}
      onPointerDown={(event) => {
        drag.current = { x: event.clientX, at: index };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}>
      {/* Every picture is in the page, so turning never waits for a download. */}
      {sources.map((src, i) => <img key={src} src={src} alt="" draggable={false} style={{ opacity: i === index ? 1 : 0 }} />)}
    </div>
  );
}

export function Reservations({ waiting, onChange }: { waiting: number; onChange: () => void }) {
  const { t, lang, errorText } = useI18n();
  const { data, error, reload } = useResource('/reservations');
  const { data: shop } = useResource('/shop');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void reload();
  }, [waiting, reload]);
  if (!data || !shop) return <Loading error={error} />;

  const setStatus = async (id: string, status: string) => {
    setProblem(null);
    try {
      await api(`/reservations/${id}`, 'PUT', { status });
    } catch (failure) {
      setProblem((failure as ApiFailure).code);
    }
    await reload();
    onChange();
  };
  const remove = async (id: string) => {
    if (!window.confirm(t('confirmDeleteRequest'))) return;
    await api(`/reservations/${id}`, 'DELETE');
    await reload();
    onChange();
  };
  const short = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
  const when = (row: any) => (row.kind === 'rent' && row.to_date !== row.from_date ? `${short(row.from_date)} – ${short(row.to_date)}` : short(row.from_date));

  return (
    <>
      <PageHead title={t('reservations')} hint={t('reservationsHint')} />
      {problem && <p className="error" role="alert">{errorText(problem)}</p>}
      {data.reservations.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <ul className="requests">
          {data.reservations.map((row: any) => {
            const chat = chatLink(row.phone, t('whatsappHello', { name: row.name, shop: shop.name, item: row.item_name }));
            return <li key={row.id} className={`card${row.status === 'new' ? ' fresh' : ''}`}>
              <div className="who">
                <strong>{row.name}</strong>
                <a className="mono" href={`tel:${row.phone.replace(/[^+\d]/g, '')}`}>{row.phone}</a>
              </div>
              <p>
                <span className="badge">{t(`ask_${row.kind}` as 'ask_rent')}</span>{' '}
                <a href={`/${shop.slug}?item=${row.item_id}`} target="_blank" rel="noopener" title={t('seeOnSite')}>{row.item_name}</a>
                {row.from_date && <> · <b>{when(row)}</b></>}
              </p>
              {(row.size || row.note || row.quantity > 1) && <p className="hint">
                {[row.size && `${shop.optionsLabel}: ${row.size}`, row.quantity > 1 && `× ${row.quantity}`, row.note].filter(Boolean).join(' · ')}
              </p>}
              <div className="toolbar">
                <select className="input" aria-label={t('status')} value={row.status} onChange={(e) => setStatus(row.id, e.target.value)}>
                  {STATUSES.map((status) => <option key={status} value={status}>{t(`st_${status}`)}</option>)}
                </select>
                {chat && <a className="btn" href={chat} target="_blank" rel="noopener"><MessageCircle size={15} aria-hidden />{t('whatsapp')}</a>}
                <span className="hint">{formatDate(row.created_at, lang)}</span>
                <button className="btn small danger" aria-label={t('deleteRequest')} onClick={() => remove(row.id)}><Trash2 size={15} aria-hidden /></button>
              </div>
            </li>;
          })}
        </ul>
      )}
    </>
  );
}

interface Draft {
  id?: string;
  category: string;
  name: string;
  about: string;
  sizes: string;
  rent: string;
  sale: string;
  deposit: string;
  visible: boolean;
  frames: number;
  media?: string;
}

const blank = (category: string): Draft => ({ category, name: '', about: '', sizes: '', rent: '', sale: '', deposit: '', visible: true, frames: 0 });
const toDraft = (item: any): Draft => ({
  id: item.id, category: item.category, name: item.name, about: item.about ?? '', sizes: item.sizes ?? '',
  rent: item.rent ? String(item.rent) : '', sale: item.sale ? String(item.sale) : '', deposit: item.deposit ? String(item.deposit) : '',
  visible: item.visible === 1, frames: item.frames, media: item.media,
});
const pictureList = (media: string | undefined, frames: number) => (media ? Array.from({ length: frames }, (_, i) => `${media}${i}.jpg`) : []);

function ItemEditor({ start, shop, onClose, onSaved }: { start: Draft; shop: any; onClose: () => void; onSaved: () => void }) {
  const { t, errorText } = useI18n();
  const [draft, setDraft] = useState(start);
  const [fresh, setFresh] = useState<Blob[] | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((old) => ({ ...old, ...patch }));

  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const prepare = async (files: FileList | null, from: 'video' | 'photos') => {
    if (!files?.length) return;
    setProblem(null);
    try {
      const step = (n: number, m: number) => setProgress(t('making', { n, m }));
      const frames = from === 'video' ? await framesFromVideo(files[0], step) : await framesFromPhotos([...files].slice(0, 72), step);
      setFresh(frames);
      setPreviews(frames.map((blob) => URL.createObjectURL(blob)));
    } catch (failure) {
      setProblem((failure as Error).message);
    } finally {
      setProgress(null);
    }
  };

  const reverse = () => {
    if (!fresh) return;
    setFresh([fresh[0], ...fresh.slice(1).reverse()]);
    setPreviews([previews[0], ...previews.slice(1).reverse()]);
  };

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setProblem(null);
    const amount = (text: string) => (text.trim() ? Math.round(Number(text)) : null);
    const body = {
      category: draft.category, name: draft.name, about: draft.about || null, sizes: draft.sizes || null,
      rent: amount(draft.rent), sale: amount(draft.sale), deposit: amount(draft.deposit), visible: draft.visible,
    };
    try {
      let id = draft.id;
      if (id) await api(`/items/${id}`, 'PUT', body);
      else id = (await api<{ id: string }>('/items', 'POST', body)).id;
      set({ id });
      if (fresh) {
        setProgress(t('uploading'));
        const form = new FormData();
        fresh.forEach((blob, i) => form.append('frame', blob, `${i}.jpg`));
        const result = await api<{ frames: number; media: string }>(`/items/${id}/frames`, 'POST', form);
        set({ frames: result.frames, media: result.media });
        setFresh(null);
      }
      onSaved();
      onClose();
    } catch (failure) {
      setProblem((failure as ApiFailure).code ?? 'server_error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const remove = async () => {
    if (!draft.id || !window.confirm(t('confirmDeleteItem'))) return;
    await api(`/items/${draft.id}`, 'DELETE');
    onSaved();
    onClose();
  };

  const shown = fresh ? previews : pictureList(draft.media, draft.frames);
  return (
    <Drawer title={draft.id ? t('editItem') : t('addItem')} onClose={onClose} footer={<>
      <button className="btn primary" disabled={busy || !draft.name.trim()} onClick={() => save()}>{t('save')}</button>
      {draft.id && <button className="btn danger" onClick={remove}><Trash2 size={15} aria-hidden />{t('deleteItem')}</button>}
    </>}>
      <form className="form" onSubmit={save}>
        <Field label={t('name')} wide><input className="input" required maxLength={80} value={draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('kind')}>
          <select className="input" value={draft.category} onChange={(e) => set({ category: e.target.value })}>
            {/* A piece may sit in a category the shop later renamed; keep it choosable. */}
            {[...new Set([...shop.categories, draft.category])].map((name: string) => <option key={name} value={name}>{name}</option>)}
          </select>
        </Field>
        <Field label={shop.optionsLabel} hint={t('sizesHint')}><input className="input" maxLength={80} value={draft.sizes} onChange={(e) => set({ sizes: e.target.value })} /></Field>
        {(shop.modes.rent ? ['rent', 'sale', 'deposit'] as const : ['sale'] as const).map((key) => (
          <Field key={key} label={`${t(key)} (${shop.currency.symbol})`} hint={t('priceHint')}>
            <input className="input" type="number" inputMode="numeric" min="0" step="1" value={draft[key]} onChange={(e) => set({ [key]: e.target.value })} />
          </Field>
        ))}
        <Field label={t('about')} wide><textarea className="input" rows={3} maxLength={600} value={draft.about} onChange={(e) => set({ about: e.target.value })} /></Field>
        <label className="check wide"><input type="checkbox" checked={draft.visible} onChange={(e) => set({ visible: e.target.checked })} />{t('visibleOnSite')}</label>
      </form>

      <section className="pictures">
        <h3>{t('pictures')}</h3>
        <p className="hint">{t('filmTips')}</p>
        <div className="toolbar">
          <label className="btn"><Film size={16} aria-hidden />{t('fromVideo')}
            <input type="file" accept="video/*" hidden disabled={!!progress} onChange={(e) => { void prepare(e.target.files, 'video'); e.target.value = ''; }} />
          </label>
          <label className="btn"><Images size={16} aria-hidden />{t('fromPhotos')}
            <input type="file" accept="image/*" multiple hidden disabled={!!progress} onChange={(e) => { void prepare(e.target.files, 'photos'); e.target.value = ''; }} />
          </label>
          {fresh && <button type="button" className="btn" onClick={reverse}>{t('reverse')}</button>}
        </div>
        {progress && <p role="status">{progress}</p>}
        {problem && <p className="error" role="alert">{errorText(problem)}</p>}
        {shown.length ? <>
          <Spin sources={shown} label={draft.name} />
          <p className="hint">{t('framesCount', { n: shown.length })}</p>
        </> : <p className="hint">{t('noPictures')}</p>}
      </section>
    </Drawer>
  );
}

export function Items() {
  const { t } = useI18n();
  const { data, error, reload } = useResource('/items');
  const { data: shop } = useResource('/shop');
  const [open, setOpen] = useState<Draft | null>(null);
  if (!data || !shop) return <Loading error={error} />;
  const symbol = shop.currency.symbol;

  return (
    <>
      <PageHead title={t('items')} hint={t('itemsHint')}>
        <button className="btn primary" onClick={() => setOpen(blank(shop.categories[0]))}><Plus size={16} aria-hidden />{t('addItem')}</button>
      </PageHead>
      <SiteLink slug={shop.slug} />
      {data.items.length === 0 ? <div className="card empty">{t('noData')}</div> : (
        <ul className="stock">
          {data.items.map((item: any) => (
            <li key={item.id}>
              <button className="card" onClick={() => setOpen(toDraft(item))}>
                {item.frames ? <img src={`${item.media}0.jpg`} alt="" loading="lazy" /> : <span className="blank">{t('noPictures')}</span>}
                <strong>{item.name}</strong>
                <span className="hint">{item.category}{(item.rent ?? item.sale) ? ` · ${item.rent ?? item.sale} ${symbol}` : ''}{item.visible ? '' : ` · ${t('hidden')}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <ItemEditor start={open} shop={shop} onClose={() => setOpen(null)} onSaved={reload} />}
    </>
  );
}

/** The shop's own address, ready to send to customers. */
function SiteLink({ slug }: { slug: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const url = `${location.origin}/${slug}`;
  return (
    <div className="card site-link">
      <strong>{t('siteLink')}</strong>
      <a className="mono" dir="ltr" href={url} target="_blank" rel="noopener">{url}</a>
      <button className="btn small" type="button" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => prompt(t('siteLink'), url))}>
        {copied ? t('copied') : t('copyLink')}
      </button>
    </div>
  );
}

export function Shop() {
  const { t, errorText } = useI18n();
  const { data, error, reload } = useResource('/shop');
  const [form, setForm] = useState<any>(null);
  const [state, setState] = useState<string | null>(null);
  const [logoState, setLogoState] = useState<string | null>(null);
  useEffect(() => {
    // Filled once: a logo upload reloads the shop, and must not undo unsaved choices.
    if (data) setForm((old: any) => old ?? {
      name: data.name, whatsapp: data.whatsapp, address: data.address, email: data.email, currency: data.currency.code, rentDays: data.rentDays,
      color: data.look.color, font: data.look.font, tagline: data.look.tagline, categories: data.categories.join('\n'), modes: data.modes,
      optionsLabel: data.optionsLabel,
    });
  }, [data]);
  if (!data || !form) return <Loading error={error} />;

  const readable = contrastWithWhite(form.color) >= 4.5;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setState(null);
    try {
      await api('/shop', 'PUT', {
        ...form, whatsapp: form.whatsapp.replace(/\s/g, ''), rentDays: Number(form.rentDays),
        categories: form.categories.split('\n').map((line: string) => line.trim()).filter(Boolean),
      });
      setState('saved');
      await reload();
    } catch (failure) {
      setState((failure as ApiFailure).code);
    }
  };
  const set = (patch: object) => setForm((old: any) => ({ ...old, ...patch }));
  const setMode = (mode: string, on: boolean) => set({ modes: { ...form.modes, [mode]: on } });
  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoState(null);
    try {
      const body = new FormData();
      body.append('logo', await smallPng(file), 'logo.png');
      await api('/shop/logo', 'POST', body);
      await reload();
    } catch (failure) {
      setLogoState((failure as ApiFailure).code ?? (failure as Error).message);
    }
  };
  const removeLogo = async () => {
    await api('/shop/logo', 'DELETE');
    await reload();
  };

  return (
    <>
      <PageHead title={t('shop')} hint={t('shopHint')} />
      <SiteLink slug={data.slug} />
      <form className="card form" onSubmit={save}>
        <Field label={t('shopName')}><input className="input" required maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('shopWhatsapp')} hint={t('shopWhatsappHint')}><input className="input" dir="ltr" type="tel" value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></Field>
        <Field label={t('shopEmail')} hint={t('shopEmailHint')}><input className="input" dir="ltr" type="email" maxLength={120} value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label={t('shopAddress')} wide><input className="input" maxLength={200} value={form.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        <Field label={t('shopCurrency')}>
          <select className="input" value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {data.currencies.map((row: any) => <option key={row.code} value={row.code}>{row.name_ar} ({row.symbol_ar})</option>)}
          </select>
        </Field>

        <h3 className="wide">{t('look')}</h3>
        <div className="wide brand-preview" style={{ background: form.color }}>
          <div className="brand-name">
            {data.look.logo && <img src={data.look.logo} alt="" />}
            <strong style={{ fontFamily: FONT_FAMILY[form.font as 'ruqaa'] }}>{form.name}</strong>
          </div>
          {form.tagline && <span>{form.tagline}</span>}
        </div>
        <Field label={t('logo')} hint={t('logoHint')} wide>
          <div className="toolbar">
            <label className="btn"><ImagePlus size={16} aria-hidden />{t('chooseLogo')}
              <input type="file" accept="image/png,image/*" hidden onChange={(e) => { void uploadLogo(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {data.look.logo && <button type="button" className="btn" onClick={removeLogo}>{t('removeLogo')}</button>}
            {logoState && <span className="error" role="alert">{errorText(logoState)}</span>}
          </div>
        </Field>
        <Field label={t('brandColor')} wide>
          <div className="swatches">
            {SWATCHES.map((color) => <button key={color} type="button" aria-label={color} aria-pressed={form.color === color}
              style={{ background: color }} onClick={() => set({ color })} />)}
            <input type="color" aria-label={t('brandColor')} value={form.color} onChange={(e) => set({ color: e.target.value })} />
          </div>
          {!readable && <span className="error" role="alert">{t('tooLight')}</span>}
        </Field>
        <Field label={t('lettering')}>
          <select className="input" value={form.font} onChange={(e) => set({ font: e.target.value })}>
            {FONTS.map((font) => <option key={font} value={font}>{t(`font_${font}`)}</option>)}
          </select>
        </Field>
        <Field label={t('tagline')} hint={t('taglineHint')}><input className="input" maxLength={80} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field>

        <h3 className="wide">{t('selling')}</h3>
        <div className="wide toolbar">
          {(['rent', 'sell', 'fit'] as const).map((mode) => (
            <label key={mode} className="check"><input type="checkbox" checked={form.modes[mode]} onChange={(e) => setMode(mode, e.target.checked)} />{t(`mode_${mode}`)}</label>
          ))}
        </div>
        {form.modes.rent && <Field label={t('rentDays')}><input className="input" type="number" min="1" max="30" value={form.rentDays} onChange={(e) => set({ rentDays: e.target.value })} /></Field>}
        <Field label={t('optionsLabel')} hint={t('optionsLabelHint')}><input className="input" required maxLength={30} value={form.optionsLabel} onChange={(e) => set({ optionsLabel: e.target.value })} /></Field>
        <Field label={t('categories')} hint={t('categoriesHint')} wide>
          <textarea className="input" rows={5} value={form.categories} onChange={(e) => set({ categories: e.target.value })} />
        </Field>

        <div className="wide toolbar">
          <button className="btn primary" disabled={!readable}>{t('save')}</button>
          {state && <span role={state === 'saved' ? 'status' : 'alert'} className={state === 'saved' ? '' : 'error'}>{state === 'saved' ? t('saved') : errorText(state)}</span>}
        </div>
      </form>
    </>
  );
}
