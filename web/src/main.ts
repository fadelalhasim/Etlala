import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/aref-ruqaa/latin-700.css';
import '@fontsource-variable/readex-pro/wght.css';
import './style.css';
import { COLLECTIONS, FABRICS, GOWNS, TEXT, type Bi, type FabricId, type Gown, type Lang, type TextKey } from './data';
import { CITIES } from './heritage';
import { COUNTRIES, fullNumber, hereCode } from './countries';
import { PHONE, Stage } from './stage';

interface Look { color: number; fabric: FabricId; veil: boolean }
interface Pick extends Look { id: string }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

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

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** A shared link carries the gown and the choices made for it: ?gown=lujain&color=ivory&fabric=satin&veil=1 */
const shared = new URLSearchParams(location.search);
let lang: Lang = memory.read<string>('lang', shared.get('lang') ?? 'ar') === 'en' ? 'en' : 'ar';
const t = (key: TextKey) => TEXT[lang][key];
const say = (text: Bi) => text[lang];

/** Prices and hidden gowns come from the admin panel. Without the server, every gown shows unpriced. */
async function availableGowns(): Promise<Gown[]> {
  try {
    const response = await fetch('/v1/gowns', { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return GOWNS;
    const { gowns } = (await response.json()) as { gowns: { id: string; name: Bi; price: Gown['price'] }[] };
    const merged = gowns.flatMap((row) => {
      const gown = GOWNS.find((candidate) => candidate.id === row.id);
      return gown ? [{ ...gown, name: row.name, price: row.price }] : [];
    });
    return merged.length ? merged : GOWNS;
  } catch {
    return GOWNS;
  }
}

const gowns = await availableGowns();
const looks = new Map<string, Look>(gowns.map((gown) => [gown.id, { color: 0, fabric: gown.fabric, veil: false }]));
let picks = memory.read<Pick[]>('picks', []).filter((pick) => looks.has(pick.id));
const linked = gowns.findIndex((gown) => gown.id === (location.hash.slice(1) || shared.get('gown')));
if (linked >= 0 && !gowns[linked].city) {
  const look = looks.get(gowns[linked].id)!;
  look.color = Math.max(0, gowns[linked].colors.findIndex((color) => color.id === shared.get('color')));
  look.fabric = FABRICS.find((fabric) => fabric.id === shared.get('fabric'))?.id ?? look.fabric;
  look.veil = !!gowns[linked].veil && shared.get('veil') === '1';
}
let index = Math.max(0, linked);
let opened = false;
let stage: Stage | null = null;
const lifted = { train: false, veil: false };
/** The hint leaves for good once the visitor has turned a gown. */
let hinted = memory.read('hinted', false);
/** Opening a gown adds a step to the browser history, so the phone's back button closes it. */
let stepped = false;

const current = () => gowns[index];
const lookOf = (gown: Gown) => looks.get(gown.id)!;
const describe = (gown: Gown, look: Look) =>
  gown.city ? t('cityDress') : [say(gown.colors[look.color].name), say(FABRICS.find((f) => f.id === look.fabric)!.name), look.veil ? t('veilOn') : ''].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');

function notice(text: string) {
  document.querySelector('.notice')?.remove();
  const box = document.createElement('p');
  box.className = 'notice';
  box.setAttribute('role', 'alert');
  box.textContent = text;
  document.body.append(box);
  setTimeout(() => box.remove(), 6000);
}

/** Makes long names smaller, so the gown does not hide their last letters. */
function fitName() {
  const name = $('name');
  name.style.fontSize = '';
  const phone = matchMedia(PHONE).matches;
  const edge = parseFloat(getComputedStyle(document.querySelector('.bar')!).paddingLeft);
  const room = phone ? innerWidth - edge * 2 : innerWidth / 2 - edge - innerHeight * 0.24;
  const range = document.createRange();
  range.selectNodeContents(name);
  const { width } = range.getBoundingClientRect();
  if (width > room) name.style.fontSize = `${(parseFloat(getComputedStyle(name).fontSize) * Math.max(0.45, room / width)).toFixed(1)}px`;
}
window.addEventListener('resize', fitName);

// Browsing ---------------------------------------------------------------------
function drawFocus() {
  const gown = current();
  $('name').textContent = say(gown.name);
  fitName();
  $('about-name').textContent = say(gown.name);
  $('line').textContent = say(gown.line);
  $<HTMLButtonElement>('prev').disabled = index === 0;
  $<HTMLButtonElement>('next').disabled = index === gowns.length - 1;
  for (const tab of $('tabs').children) tab.setAttribute('aria-current', String((tab as HTMLElement).dataset.id === gown.collection));
  const cities = $('cities');
  cities.hidden = gown.collection !== 'heritage';
  for (const item of cities.children) {
    const on = (item as HTMLElement).dataset.id === gown.id;
    item.setAttribute('aria-current', String(on));
    if (on && !cities.hidden) cities.scrollTo({ left: (item as HTMLElement).offsetLeft - cities.clientWidth / 2 + (item as HTMLElement).offsetWidth / 2, behavior: 'smooth' });
  }
}

function drawText() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('title');
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((element) => (element.textContent = t(element.dataset.t as TextKey)));
  document.querySelectorAll<HTMLElement>('[data-label]').forEach((element) => element.setAttribute('aria-label', t(element.dataset.label as TextKey)));
  $('lang').lang = lang === 'ar' ? 'en' : 'ar';
  $('tabs').innerHTML = COLLECTIONS.filter((item) => gowns.some((gown) => gown.collection === item.id))
    .map((item) => `<button type="button" data-id="${item.id}">${say(item.name)}</button>`).join('');
  $('cities').innerHTML = gowns.filter((gown) => gown.city).map((gown) => `<button type="button" data-id="${gown.id}">${escape(say(gown.name))}</button>`).join('');
  drawPicksCount();
  drawFocus();
  if (opened) drawTailor();
  stage?.setDirection(lang === 'ar');
}

function drawPicksCount() {
  $('picks-open').hidden = !picks.length;
  $('picks-open').textContent = `${t('saved')} (${picks.length})`;
}

function go(next: number) {
  const target = Math.max(0, Math.min(gowns.length - 1, next));
  if (stage) stage.go(target);
  else {
    index = target;
    drawFocus();
    if (opened) showGown();
  }
}

// Opened gown ------------------------------------------------------------------
function cityFacts(id: string) {
  const city = CITIES[id];
  const row = (label: TextKey, value: Bi) => `<div><dt>${t(label)}</dt><dd>${say(value)}</dd></div>`;
  const source = (item: { label: Bi; url: string }) => `<li><a href="${item.url}" target="_blank" rel="noopener">${say(item.label)}</a></li>`;
  return `<dl class="facts">${row('cloth', city.cloth)}${row('embroidery', city.work)}</dl>
    <details class="sources"><summary>${t('more')}</summary><dl class="facts">${row('cut', city.shape)}${row('motifs', city.motifs)}</dl>
      <h3>${t('sources')}</h3><ul>${source(city.piece)}${source(city.also)}</ul><p>${t(city.piece.url.includes('catalogit') ? 'drawn' : 'drawnPlain')}</p></details>`;
}

const SHARE = '<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 15V4.5M8 8l4-4 4 4M6 12v7.5h12V12" /></svg>';
const BACK = '<svg class="flip" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" /></svg>';
const HEART = '<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" /></svg>';

function drawTailor() {
  const gown = current();
  const look = lookOf(gown);
  const isPick = picks.some((pick) => pick.id === gown.id && pick.color === look.color && pick.fabric === look.fabric && pick.veil === look.veil);
  drawLifts();
  $('tailor').dataset.kind = gown.city ? 'city' : 'gown';
  $('tailor').innerHTML = `
    <div class="head">
      <button class="back" type="button" data-do="close">${BACK}${t('back')}</button>
      <h2 tabindex="-1">${escape(say(gown.name))}</h2>
    </div>
    <p class="line">${say(gown.line)}</p>
    ${gown.city ? cityFacts(gown.city) : `<fieldset role="radiogroup" aria-label="${t('color')}"><legend>${t('color')}</legend>
      <div class="swatches">
        ${gown.colors.map((swatch, i) => `<button type="button" class="swatch" role="radio" aria-checked="${i === look.color}" aria-label="${say(swatch.name)}" style="--c:${swatch.hex}" data-color="${i}"></button>`).join('')}
        <output>${say(gown.colors[look.color].name)}</output>
      </div>
    </fieldset>
    <div class="two">
      <fieldset role="radiogroup" aria-label="${t('fabric')}"><legend>${t('fabric')}</legend>
        <div class="choice">${FABRICS.map((fabric) => `<button type="button" role="radio" aria-checked="${fabric.id === look.fabric}" data-fabric="${fabric.id}">${say(fabric.name)}</button>`).join('')}</div>
      </fieldset>
      ${gown.veil ? `<fieldset role="radiogroup" aria-label="${t('veil')}"><legend>${t('veil')}</legend>
        <div class="choice">
          <button type="button" role="radio" aria-checked="${look.veil}" data-veil="1">${t('veilOn')}</button>
          <button type="button" role="radio" aria-checked="${!look.veil}" data-veil="0">${t('veilOff')}</button>
        </div>
      </fieldset>` : ''}
    </div>`}
    ${gown.price ? `<dl class="price"><dt>${t('price')}</dt><dd>${gown.price.amount.toLocaleString('en-US')} ${escape(say(gown.price.symbol))}</dd></dl>` : ''}
    <div class="acts">
      <button class="solid" type="button" data-do="book">${t('book')}</button>
      <button class="round heart" type="button" data-do="pick" aria-pressed="${isPick}" aria-label="${t('save')}" title="${isPick ? t('unsave') : t('save')}">${HEART}</button>
      <button class="round share" type="button" data-do="share" aria-label="${t('share')}" title="${t('share')}">${SHARE}</button>
    </div>`;
}

/** Lift buttons do the same as holding the cloth, for keyboards and small screens. */
function drawLifts() {
  const gown = current();
  const worn = { train: opened && !!stage && !!gown.train, veil: opened && !!stage && !!gown.veil && lookOf(gown).veil };
  for (const part of ['train', 'veil'] as const) {
    if (!worn[part]) lifted[part] = false;
    const button = $(`lift-${part}`);
    button.hidden = !worn[part];
    button.setAttribute('aria-pressed', String(lifted[part]));
    button.textContent = t(part === 'train' ? (lifted.train ? 'lowerTrain' : 'liftTrain') : lifted.veil ? 'lowerVeil' : 'liftVeil');
  }
  $('hint').hidden = !opened || !stage || hinted;
  $('hint').textContent = t(worn.train ? 'liftHint' : 'spinHint');
}
function learned() {
  if (hinted) return;
  hinted = true;
  memory.write('hinted', true);
  $('hint').hidden = true;
}
function setLift(part: 'train' | 'veil', on: boolean) {
  lifted[part] = on;
  stage?.raise(part, on);
  drawLifts();
}

function dress() {
  const gown = current();
  const look = lookOf(gown);
  stage?.dress(gown.colors[look.color].hex, look.fabric, look.veil).catch(() => notice(t('loadError')));
}

/** Shows the gown in view in the open panel, also when moving from one to the next. */
function showGown() {
  lifted.train = lifted.veil = false;
  history.replaceState(null, '', `${location.pathname}#${current().id}`);
  drawTailor();
  dress();
}

function setOpen(next: boolean, byBrowser = false) {
  if (next === opened) return;
  if (next && !byBrowser) {
    history.pushState(null, '', `${location.pathname}#${current().id}`);
    stepped = true;
  } else if (!next && !byBrowser) {
    if (stepped) history.back();
    else history.replaceState(null, '', location.pathname);
  }
  if (!next) stepped = false;
  opened = next;
  document.body.dataset.view = next ? 'open' : 'browse';
  $('tailor').hidden = !next;
  stage?.setOpen(next);
  if (next) {
    showGown();
    $('tailor').querySelector('h2')!.focus({ preventScroll: true });
  } else {
    drawLifts();
    $('open').focus({ preventScroll: true });
  }
}

window.addEventListener('popstate', () => {
  const at = gowns.findIndex((gown) => gown.id === location.hash.slice(1));
  if (at < 0) return setOpen(false, true);
  if (at !== index) {
    index = at;
    go(at);
    drawFocus();
  }
  if (opened) return showGown();
  setOpen(true, true);
  stepped = true;
});

$('tailor').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button) return;
  const { color, fabric, veil, do: action } = button.dataset;
  const look = lookOf(current());
  if (action === 'close') return setOpen(false);
  if (action === 'book') return openBooking();
  if (action === 'share') return void share();
  if (action === 'pick') togglePick();
  if (color) look.color = Number(color);
  if (fabric) look.fabric = fabric as FabricId;
  if (veil) look.veil = veil === '1';
  const again = color ? `[data-color="${color}"]` : fabric ? `[data-fabric="${fabric}"]` : veil ? `[data-veil="${veil}"]` : '[data-do="pick"]';
  drawTailor();
  $('tailor').querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
  if (!action) dress();
});

// Sharing ---------------------------------------------------------------------
async function share() {
  const gown = current();
  const look = lookOf(gown);
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set('gown', gown.id);
  if (!gown.city) {
    link.searchParams.set('color', gown.colors[look.color].id);
    link.searchParams.set('fabric', look.fabric);
    if (look.veil) link.searchParams.set('veil', '1');
  }
  if (lang === 'en') link.searchParams.set('lang', 'en');
  // Phones open their own list of chats. Computers copy the link.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    return navigator.share({ title: say(gown.name), url: link.href }).catch(() => {});
  }
  try {
    await navigator.clipboard.writeText(link.href);
    notice(t('copied'));
  } catch {
    // Without permission to copy, the link is shown ready to be copied by hand.
    prompt(t('share'), link.href);
  }
}

// Saved picks ------------------------------------------------------------------
function togglePick() {
  const gown = current();
  const look = lookOf(gown);
  const same = (pick: Pick) => pick.id === gown.id && pick.color === look.color && pick.fabric === look.fabric && pick.veil === look.veil;
  picks = picks.some(same) ? picks.filter((pick) => !same(pick)) : [...picks, { id: gown.id, ...look }];
  memory.write('picks', picks);
  drawPicksCount();
}

const CLOSE = () => `<button class="x" type="button" data-do="close" aria-label="${t('close')}"><svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" /></svg></button>`;

function drawPicks() {
  $('picks').innerHTML = `<div class="sheet"><header><h2>${t('saved')}</h2>${CLOSE()}</header>
    <ul class="picks">${picks.map((pick, i) => {
      const gown = gowns.find((candidate) => candidate.id === pick.id)!;
      return `<li><button class="open" type="button" data-pick="${i}"><span class="dot" style="--c:${gown.colors[pick.color].hex}"></span><span><strong>${escape(say(gown.name))}</strong>${describe(gown, pick)}</span></button>
        <button class="quiet" type="button" data-remove="${i}" aria-label="${t('remove')} ${escape(say(gown.name))}">${t('remove')}</button></li>`;
    }).join('')}</ul></div>`;
}

$('picks-open').addEventListener('click', () => {
  drawPicks();
  $<HTMLDialogElement>('picks').showModal();
});
$('picks').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (event.target === $('picks') || button?.dataset.do === 'close') return $<HTMLDialogElement>('picks').close();
  if (button?.dataset.remove) {
    picks.splice(Number(button.dataset.remove), 1);
    memory.write('picks', picks);
    drawPicksCount();
    drawPicks();
    if (opened) drawTailor();
    if (!picks.length) $<HTMLDialogElement>('picks').close();
  }
  if (button?.dataset.pick) {
    const { id, ...look } = picks[Number(button.dataset.pick)];
    looks.set(id, look);
    index = gowns.findIndex((gown) => gown.id === id);
    stage?.go(index);
    drawFocus();
    $<HTMLDialogElement>('picks').close();
    if (opened) showGown();
    else setOpen(true);
  }
});

// Booking ------------------------------------------------------------------------
function openBooking() {
  const gown = current();
  const details = describe(gown, lookOf(gown));
  const dialog = $<HTMLDialogElement>('booking');
  const code = memory.read('code', hereCode());
  const today = new Date().toLocaleDateString('en-CA');
  dialog.innerHTML = `<form class="sheet" novalidate>
    <header><h2>${t('bookTitle')}</h2>${CLOSE()}</header>
    <p>${escape(t('bookFor').replace('{gown}', say(gown.name)).replace('{details}', details))}</p>
    <label class="field">${t('name')}<input name="name" autocomplete="name" maxlength="80" /><span class="error" data-for="name" hidden></span></label>
    <div class="field"><label for="phone">${t('phone')}</label>
      <div class="dial">
        <select name="code" aria-label="${t('country')}">${COUNTRIES.map((item) => `<option value="${item.code}" ${item.code === code ? 'selected' : ''}>${say(item.name)} \u2066+${item.code}\u2069</option>`).join('')}</select>
        <input id="phone" name="phone" type="tel" inputmode="tel" dir="ltr" autocomplete="tel" maxlength="20" />
      </div><span class="error" data-for="phone" hidden></span></div>
    <label class="field"><span>${t('date')} <small>(${t('optional')})</small></span><input name="date" type="date" min="${today}" /></label>
    <p class="error" role="alert" data-for="form" hidden></p>
    <button class="solid">${t('send')}</button>
    <p class="fine">${t('privacy')}</p>
  </form>`;
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('[name=name]')!.focus();
}

const LATIN = (text: string) => text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

$('booking').addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (event.target === $('booking') || button?.dataset.do === 'close') $<HTMLDialogElement>('booking').close();
});
// A mistake is marked until the visitor starts to correct it.
$('booking').addEventListener('input', (event) => {
  const field = event.target as HTMLInputElement;
  const name = field.name === 'code' ? 'phone' : field.name;
  const box = $('booking').querySelector<HTMLElement>(`[data-for="${name}"]`);
  if (!box || box.hidden) return;
  box.hidden = true;
  $('booking').querySelector(`[name="${name}"]`)?.setAttribute('aria-invalid', 'false');
});
$('booking').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value.trim();
  const typed = LATIN(value('phone'));
  const phone = fullNumber(typed, value('code'));
  const show = (name: string, text: string | null) => {
    const box = form.querySelector<HTMLElement>(`[data-for=${name}]`)!;
    box.hidden = !text;
    box.textContent = text;
    (form.elements.namedItem(name) as HTMLElement | null)?.setAttribute('aria-invalid', String(!!text));
  };
  const badName = !value('name');
  const badPhone = !/^\+?[0-9 ()-]{7,20}$/.test(typed) || typed.replace(/\D/g, '').length < 7 || phone.length > 16;
  show('name', badName ? t('nameError') : null);
  show('phone', badPhone ? t('phoneError') : null);
  show('form', null);
  if (badName || badPhone) return (form.elements.namedItem(badName ? 'name' : 'phone') as HTMLElement).focus();

  const gown = current();
  const look = lookOf(gown);
  const button = form.querySelector<HTMLButtonElement>('.solid')!;
  button.disabled = true;
  button.textContent = t('sending');
  try {
    const response = await fetch('/v1/fittings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        gownId: gown.id, name: value('name'), phone, eventDate: value('date') || undefined, veil: look.veil,
        // Staff read these in the admin panel, which is Arabic first.
        color: gown.colors[look.color].name.ar, fabric: FABRICS.find((f) => f.id === look.fabric)!.name.ar,
      }),
    });
    if (!response.ok) throw response.status;
    memory.write('code', value('code'));
    $('booking').innerHTML = `<div class="sheet"><header><h2 tabindex="-1">${t('sent')}</h2>${CLOSE()}</header><p>${t('sentBody')}</p><button class="solid" type="button" data-do="close">${t('close')}</button></div>`;
    $('booking').querySelector('h2')!.focus();
  } catch (status) {
    show('form', status === 429 ? t('rateError') : t('sendError'));
    button.disabled = false;
    button.textContent = t('send');
  }
});

// Page controls ------------------------------------------------------------------
$('tabs').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest('button')?.dataset.id;
  if (!id) return;
  if (opened) setOpen(false);
  go(gowns.findIndex((gown) => gown.collection === id));
});
$('cities').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest('button')?.dataset.id;
  if (!id) return;
  if (opened) setOpen(false);
  go(gowns.findIndex((gown) => gown.id === id));
});
document.querySelector('.logo')!.addEventListener('click', (event) => {
  event.preventDefault();
  if (opened) setOpen(false);
  go(0);
});
$('prev').addEventListener('click', () => go((stage?.index ?? index) - 1));
$('next').addEventListener('click', () => go((stage?.index ?? index) + 1));
$('open').addEventListener('click', () => setOpen(true));
$('lift-train').addEventListener('click', () => setLift('train', !lifted.train));
$('lift-veil').addEventListener('click', () => setLift('veil', !lifted.veil));
$('lang').addEventListener('click', () => {
  lang = lang === 'ar' ? 'en' : 'ar';
  memory.write('lang', lang);
  drawText();
});
window.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && opened) return setOpen(false);
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || (event.target as HTMLElement).closest('[role=radiogroup], nav')) return;
  const forward = (event.key === 'ArrowRight') === (lang === 'en');
  go((stage?.index ?? index) + (forward ? 1 : -1));
});

// On phones the controls sit right above the panel, whatever its height.
new ResizeObserver(() => {
  const height = $('tailor').offsetHeight;
  if (!height) return;
  document.body.style.setProperty('--panel', `${height}px`);
  if (stage) stage.panel = height;
}).observe($('tailor'));

drawText();
try {
  stage = new Stage($<HTMLCanvasElement>('stage'), gowns, {
    focus: (next) => {
      const same = index === next;
      index = next;
      drawFocus();
      if (!opened || same) return;
      showGown();
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('tailor').animate([{ opacity: 0 }, { opacity: 1 }], 260);
    },
    turned: learned,
    open: () => setOpen(true),
    grabbed: () => {
      lifted.train = lifted.veil = false;
      learned();
      drawLifts();
    },
    failed: (gown) => gown.id === current().id && notice(t('loadError')),
  });
  stage.setDirection(lang === 'ar');
  stage.go(index, true);
  await Promise.all([stage.loadAll(index), document.fonts.load('700 100px "Aref Ruqaa"', 'إطلالة')]).catch(() => {});
} catch (error) {
  console.error(error);
  stage = null;
  notice(t('noWebgl'));
}
fitName();
$('curtain').classList.add('gone');
if (linked >= 0) setOpen(true, true);
