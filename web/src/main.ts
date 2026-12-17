import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/amiri/arabic-700.css';
import '@fontsource/reem-kufi/arabic-700.css';
import '@fontsource-variable/readex-pro/wght.css';
import './style.css';
import { COUNTRIES, fullNumber, hereCode } from './countries';
import { Spin } from './spin';

interface Shop {
  slug: string;
  name: string;
  whatsapp: string;
  address: string;
  rentDays: number;
  open: boolean;
  currency: { code: string; symbol: string };
  look: { color: string; font: string; tagline: string; logo: string | null };
  categories: string[];
  modes: { rent: boolean; sell: boolean; fit: boolean };
  optionsLabel: string;
}
interface Item {
  id: string;
  category: string;
  name: string;
  about: string | null;
  sizes: string | null;
  rent: number | null;
  sale: number | null;
  deposit: number | null;
  frames: number;
  media: string;
  held: { from: string; to: string }[];
}
type Ask = 'rent' | 'buy' | 'fitting';

// Nouns, not commands, so the words suit everyone.
const ASK: Record<Ask, { title: string; button: string }> = {
  rent: { title: 'حجز للإيجار', button: 'حجز للإيجار' },
  buy: { title: 'طلب شراء', button: 'طلب شراء' },
  fitting: { title: 'موعد قياس', button: 'موعد قياس' },
};
const TIP = { turn: 'السحب للتدوير، واللمس للتكبير', zoomed: 'السحب للتنقل، واللمس للرجوع' };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const LATIN = (text: string) => text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

/** Storage can be blocked in private windows. The site works without it. */
const memory = {
  read<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
    } catch {
      return fallback;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch { /* Not saved, nothing else changes. */ }
  },
};

const getJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<T>;
};

/** Every shop lives at /<slug>. */
const slug = decodeURIComponent(location.pathname.split('/')[1] ?? '').toLowerCase();
const base = `/${slug}`;

/** Shown instead of a shop: the platform's own page, a missing shop or a paused one. */
function plainPage(title: string, text: string): never {
  document.title = title;
  $('logo-name').textContent = title;
  $('logo').removeAttribute('href');
  $('kinds').hidden = true;
  $('grid').hidden = true;
  $('empty').hidden = false;
  $('empty').textContent = text;
  throw new Error('no shop');
}

if (!slug) plainPage('مواقع المحلات', 'موقع لكل محل، يعرض بضاعته من كل الجهات ويستقبل الطلبات. لكل محل رابطه الخاص.');
const shop = await getJson<Shop>(`/v1/shops/${encodeURIComponent(slug)}`).catch(() => plainPage('المحل غير موجود', 'يرجى التأكد من الرابط.'));
if (!shop.open) plainPage(shop.name, 'الموقع متوقف مؤقتًا. للتواصل مع المحل مباشرة.');
const { items } = await getJson<{ items: Item[] }>(`/v1/shops/${encodeURIComponent(slug)}/items`);
let category = '';
let spin: Spin | null = null;
let shown: Item | null = null;
/** Opening a piece adds a step to the browser history, so the phone's back button closes it. */
let stepped = false;

const money = (amount: number) => `${amount.toLocaleString('en-US')} ${shop.currency.symbol}`;
const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' });
const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);
  return next.toLocaleDateString('en-CA');
};
const today = () => new Date().toLocaleDateString('en-CA');
/** Commas separate the options, so «50 مل» stays one. Without commas, spaces do. */
const sizesOf = (item: Item) => {
  const text = item.sizes ?? '';
  return text.split(/[,،]/.test(text) ? /[,،]+/ : /\s+/).map((size) => size.trim()).filter(Boolean);
};
const chatTo = (text: string) => (shop.whatsapp ? `https://wa.me/${shop.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : '');

function notice(text: string) {
  document.querySelector('.notice')?.remove();
  const box = document.createElement('p');
  box.className = 'notice';
  box.setAttribute('role', 'alert');
  box.textContent = text;
  document.body.append(box);
  setTimeout(() => box.remove(), 5000);
}

// The list ----------------------------------------------------------------------
function drawList() {
  // The shop's own order first, then any piece left in a category it later dropped.
  const used = [...new Set([...shop.categories, ...items.map((item) => item.category)])].filter((name) => items.some((item) => item.category === name));
  $('kinds').hidden = used.length < 2;
  $('kinds').innerHTML = ['', ...used].map((name) => `<button type="button" data-kind="${escape(name)}" aria-pressed="${name === category}">${name ? escape(name) : 'الكل'}</button>`).join('');
  const list = items.filter((item) => !category || item.category === category);
  $('empty').hidden = list.length > 0;
  $('grid').innerHTML = list.map((item) => `<li><a class="card" href="${base}?item=${item.id}" data-item="${item.id}">
    <img src="${item.media}0.jpg" alt="" loading="lazy" decoding="async" />
    <strong>${escape(item.name)}</strong>
    <span>${shop.modes.rent && item.rent ? `إيجار ${money(item.rent)}` : item.sale ? money(item.sale) : escape(item.category)}</span>
  </a></li>`).join('');
}

$('kinds').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button) return;
  category = button.dataset.kind ?? '';
  drawList();
});
$('grid').addEventListener('click', (event) => {
  const link = (event.target as HTMLElement).closest<HTMLElement>('[data-item]');
  if (!link || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  open(items.find((item) => item.id === link.dataset.item)!);
});

// One piece ---------------------------------------------------------------------
const SHARE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 15V4.5M8 8l4-4 4 4M6 12v7.5h12V12" /></svg>';
const BACK = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m7.5 4 6 6-6 6" /></svg>';

/** What a customer can ask the shop for this piece. */
const offers = (item: Item) => ([
  shop.modes.rent && item.rent && 'rent',
  shop.modes.sell && 'buy',
  shop.modes.fit && 'fitting',
].filter(Boolean) as Ask[]);

function open(item: Item, byBrowser = false) {
  shown = item;
  if (!byBrowser) {
    history.pushState(null, '', `${base}?item=${item.id}`);
    stepped = true;
  }
  document.title = `${item.name} | ${shop.name}`;
  const asks = offers(item);
  const renting = shop.modes.rent && !!item.rent;
  const prices = [
    renting && ['الإيجار', money(item.rent!)],
    item.sale && [renting ? 'البيع' : 'السعر', money(item.sale)],
    renting && item.deposit && ['التأمين', money(item.deposit)],
  ].filter(Boolean) as string[][];
  const sizes = sizesOf(item);
  const piece = $('piece');
  piece.innerHTML = `
    <div class="view">
      <button class="back" type="button" data-do="close">${BACK}رجوع</button>
      <div class="stage" id="stage"></div>
      <p class="tip" id="tip">${TIP.turn}</p>
    </div>
    <div class="info">
      <p class="kind">${escape(item.category)}</p>
      <h1 id="piece-name" tabindex="-1">${escape(item.name)}</h1>
      ${prices.length ? `<dl class="prices">${prices.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
      ${sizes.length ? `<p class="sizes"><span>${escape(shop.optionsLabel)}</span>${sizes.map((size) => `<b>${escape(size)}</b>`).join('')}</p>` : ''}
      ${item.about ? `<p class="about">${escape(item.about)}</p>` : ''}
      ${renting && item.held.length ? `<p class="held">محجوزة: ${item.held.map((range) => range.from === range.to ? dayName(range.from) : `${dayName(range.from)} – ${dayName(range.to)}`).join('، ')}</p>` : ''}
      <div class="acts">
        ${asks.map((ask, i) => `<button class="${i === 0 ? 'solid' : 'line'}" type="button" data-ask="${ask}">${ASK[ask].button}</button>`).join('')}
        <button class="round" type="button" data-do="share" aria-label="مشاركة" title="مشاركة">${SHARE}</button>
      </div>
      ${shop.address ? `<p class="where">${escape(shop.address)}</p>` : ''}
    </div>`;
  piece.hidden = false;
  document.body.dataset.view = 'piece';
  scrollTo({ top: 0 });
  spin?.destroy();
  spin = new Spin($('stage'), item.media, item.frames, `${item.name}، صور من كل الجهات`);
  spin.onZoom = (zoomed) => ($('tip').textContent = zoomed ? TIP.zoomed : TIP.turn);
  if (item.frames > 1) setTimeout(() => spin?.hint(), 500);
  else $('tip').hidden = true;
  $('piece-name').focus({ preventScroll: true });
}

function close(byBrowser = false) {
  if (!shown) return;
  const id = shown.id;
  shown = null;
  spin?.destroy();
  spin = null;
  $('piece').hidden = true;
  delete document.body.dataset.view;
  document.title = shop.name;
  if (!byBrowser) {
    if (stepped) history.back();
    else history.replaceState(null, '', location.pathname);
  }
  stepped = false;
  document.querySelector<HTMLElement>(`[data-item="${id}"]`)?.focus({ preventScroll: true });
}

$('piece').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button || !shown) return;
  if (button.dataset.do === 'close') close();
  if (button.dataset.do === 'share') void share(shown);
  if (button.dataset.ask) openBooking(shown, button.dataset.ask as Ask);
});

window.addEventListener('popstate', () => {
  const item = items.find((candidate) => candidate.id === new URLSearchParams(location.search).get('item'));
  if (item) open(item, true);
  else close(true);
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && shown && !document.querySelector('dialog[open]')) close();
});

async function share(item: Item) {
  const link = new URL(`${base}?item=${item.id}`, location.origin).href;
  // Phones open their own list of chats. Computers copy the link.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    return navigator.share({ title: item.name, url: link }).catch(() => {});
  }
  try {
    await navigator.clipboard.writeText(link);
    notice('نُسخ الرابط');
  } catch {
    prompt('الرابط', link);
  }
}

// Booking -----------------------------------------------------------------------
const CLOSE = '<button class="x" type="button" data-do="close" aria-label="إغلاق"><svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" /></svg></button>';
let asking: { item: Item; ask: Ask } | null = null;

const TAKEN = 'القطعة محجوزة في بعض هذه الأيام، يرجى اختيار أيام أخرى';
const overlaps = (item: Item, from: string, to: string) => item.held.some((range) => range.from <= to && range.to >= from);

function openBooking(item: Item, ask: Ask) {
  asking = { item, ask };
  const dialog = $<HTMLDialogElement>('booking');
  const code = memory.read('code', hereCode());
  const sizes = sizesOf(item);
  const dateField = ask === 'rent'
    ? `<div class="two">
        <label class="field">الاستلام<input name="from" type="date" min="${today()}" required /></label>
        <label class="field">الإرجاع<input name="to" type="date" min="${today()}" required /></label>
      </div><span class="error" data-for="from" hidden></span>`
    : ask === 'fitting'
      ? `<label class="field"><span>اليوم المناسب <small>(اختياري)</small></span><input name="from" type="date" min="${today()}" /></label>`
      : '';
  dialog.innerHTML = `<form class="sheet" novalidate>
    <header><h2>${ASK[ask].title}</h2>${CLOSE}</header>
    <p>${escape(item.name)}${ask === 'rent' && item.rent ? ` · ${money(item.rent)}` : ask === 'buy' && item.sale ? ` · ${money(item.sale)}` : ''}</p>
    <label class="field">الاسم<input name="name" autocomplete="name" maxlength="80" /><span class="error" data-for="name" hidden></span></label>
    <div class="field"><label for="phone">رقم الهاتف</label>
      <div class="dial">
        <select name="code" aria-label="الدولة">${COUNTRIES.map((country) => `<option value="${country.code}" ${country.code === code ? 'selected' : ''}>${country.name.ar} \u2066+${country.code}\u2069</option>`).join('')}</select>
        <input id="phone" name="phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" maxlength="20" />
      </div><span class="error" data-for="phone" hidden></span></div>
    ${dateField}
    ${sizes.length > 1 ? `<label class="field">${escape(shop.optionsLabel)}<select name="size"><option value="">غير محدد بعد</option>${sizes.map((size) => `<option>${escape(size)}</option>`).join('')}</select></label>` : ''}
    ${ask === 'buy' ? `<label class="field">الكمية<input name="quantity" type="number" inputmode="numeric" min="1" max="20" value="1" /></label>` : ''}
    <p class="error" role="alert" data-for="form" hidden></p>
    <button class="solid">إرسال</button>
    <p class="fine">يصل الطلب إلى المحل، ويتواصل المحل لتأكيده. لا دفع الآن.</p>
  </form>`;
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('[name=name]')!.focus();
}

const booking = $<HTMLDialogElement>('booking');
booking.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (event.target === booking || button?.dataset.do === 'close') booking.close();
});
booking.addEventListener('input', (event) => {
  const field = event.target as HTMLInputElement;
  // Picking up the dress sets its usual return day.
  if (field.name === 'from' && asking?.ask === 'rent' && field.value) {
    const to = booking.querySelector<HTMLInputElement>('[name=to]')!;
    to.min = field.value;
    if (!to.value || to.value < field.value) to.value = addDays(field.value, shop.rentDays - 1);
  }
  const name = field.name === 'code' ? 'phone' : field.name === 'to' ? 'from' : field.name;
  const box = booking.querySelector<HTMLElement>(`[data-for="${name}"]`);
  if (box && !box.hidden) {
    box.hidden = true;
    booking.querySelector(`[name="${name}"]`)?.setAttribute('aria-invalid', 'false');
  }
});
booking.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!asking) return;
  const { item, ask } = asking;
  const form = event.target as HTMLFormElement;
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim() ?? '';
  const show = (name: string, text: string | null) => {
    const box = form.querySelector<HTMLElement>(`[data-for=${name}]`)!;
    box.hidden = !text;
    box.textContent = text;
    (form.elements.namedItem(name) as HTMLElement | null)?.setAttribute('aria-invalid', String(!!text));
  };
  const typed = LATIN(value('phone'));
  const phone = fullNumber(typed, value('code'));
  const badName = !value('name');
  const badPhone = !/^\+?[0-9 ()-]{7,20}$/.test(typed) || typed.replace(/\D/g, '').length < 7 || phone.length > 16;
  let badDates: string | null = null;
  if (ask === 'rent') {
    const from = value('from');
    const to = value('to');
    if (!from || !to) badDates = 'يوم الاستلام ويوم الإرجاع مطلوبان';
    else if (to < from) badDates = 'يوم الإرجاع قبل يوم الاستلام';
    else if (overlaps(item, from, to)) badDates = TAKEN;
    show('from', badDates);
  }
  show('name', badName ? 'الاسم مطلوب' : null);
  show('phone', badPhone ? 'رقم الهاتف غير صحيح' : null);
  show('form', null);
  if (badName || badPhone || badDates) return (form.elements.namedItem(badName ? 'name' : badPhone ? 'phone' : 'from') as HTMLElement).focus();

  const button = form.querySelector<HTMLButtonElement>('.solid')!;
  button.disabled = true;
  button.textContent = 'جارٍ الإرسال…';
  try {
    const response = await fetch('/v1/reservations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemId: item.id, kind: ask, name: value('name'), phone,
        from: value('from') || undefined, to: ask === 'rent' ? value('to') : undefined, size: value('size') || undefined,
        quantity: ask === 'buy' ? Math.min(20, Math.max(1, Math.round(Number(LATIN(value('quantity'))) || 1))) : undefined,
      }),
    });
    if (!response.ok) throw response.status;
    memory.write('code', value('code'));
    const when = ask === 'rent' ? ` من ${dayName(value('from'))} إلى ${dayName(value('to'))}` : '';
    const chat = chatTo(`مرحبًا، أرسلت طلب ${ASK[ask].title} لـ«${item.name}»${when}. الاسم: ${value('name')}`);
    booking.innerHTML = `<div class="sheet"><header><h2 tabindex="-1">وصل الطلب</h2>${CLOSE}</header>
      <p>سيتواصل المحل قريبًا لتأكيده.</p>
      ${chat ? `<a class="solid" href="${chat}" target="_blank" rel="noopener">المتابعة على واتساب</a>` : ''}
      <button class="line" type="button" data-do="close">إغلاق</button></div>`;
    booking.querySelector('h2')!.focus();
  } catch (status) {
    show('form', status === 409 ? TAKEN : status === 429 ? 'محاولات كثيرة، يرجى المحاولة بعد دقيقة' : 'تعذر الإرسال، يرجى المحاولة مرة أخرى');
    button.disabled = false;
    button.textContent = 'إرسال';
  }
});

// Start -------------------------------------------------------------------------
if (shop.look.logo) {
  const picture = new Image();
  picture.src = shop.look.logo;
  picture.alt = '';
  $('logo-name').before(picture);
}
$('logo-name').textContent = shop.name;
$<HTMLAnchorElement>('logo').href = base;
$('tagline').textContent = shop.look.tagline;
$('tagline').hidden = !shop.look.tagline;
document.title = shop.name;
const chat = chatTo('مرحبًا، عندي سؤال');
$('chat').hidden = !chat;
$<HTMLAnchorElement>('chat').href = chat;
drawList();
const linked = items.find((item) => item.id === new URLSearchParams(location.search).get('item'));
if (linked) open(linked, true);
