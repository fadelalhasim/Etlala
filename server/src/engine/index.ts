import {
  BODY_RULES, COLORS, HEIGHT_TIP, MODEST_CATEGORIES, PALETTES, TEMPLATES, UNDERTONE_NOTE,
  depthGroup, heightBand,
  type Bi, type Category, type ColorKey, type HeightBand, type Palette, type Section, type Slot,
  type Template, type Undertone,
} from './data.ts';

/** A product with its price already converted to the customer's currency. */
export interface CatalogItem {
  id: string;
  section: Section;
  category: Category;
  color: ColorKey;
  silhouette: string | null;
  length: string | null;
  formality: number;
  occasions: string[];
  modest: boolean;
  priceMinor: number;
}

export interface StyleRequest {
  section: Section;
  skinDepth: number;
  undertone: Undertone;
  bodyShape: string;
  heightCm: number;
  weightKg: number;
  modest: boolean;
  occasion: string;
  occasionName: Bi;
  budgetMinor: number;
  /** Products from the customer's recent looks. They are shown less often. */
  recentProductIds?: Set<string>;
  /** Changes which of several near-equal looks wins, so repeats feel fresh. */
  seed?: number;
}

export interface LookItem {
  slot: string;
  item: CatalogItem;
}

export interface LookResult {
  templateId: string;
  items: LookItem[];
  totalMinor: number;
  score: number;
  sizeHint: string | null;
  reasons: { key: string; ar: string; en: string }[];
  alternatives: Record<string, string[]>;
}

export type StyleOutcome =
  | { ok: true; look: LookResult }
  /** minBudgetMinor is null when the catalog cannot serve this occasion at any price. */
  | { ok: false; minBudgetMinor: number | null };

const BEAM_WIDTH = 60;
const TOP_BY_SCORE = 14;
const CHEAPEST_KEPT = 6;

/** How well a color suits the customer's skin, from 0 to 1. */
export function skinScore(color: ColorKey, palette: Palette): number {
  if (palette.best.includes(color)) return 1;
  if (palette.good.includes(color)) return 0.75;
  if (palette.avoid.includes(color)) return 0.2;
  return 0.55;
}

/** How well a silhouette suits the customer's body shape and height, from 0 to 1. */
export function fitScore(item: CatalogItem, bodyShape: string, band: HeightBand): number {
  const silhouette = item.silhouette;
  if (!silhouette) return 0.6;
  const rule = BODY_RULES[bodyShape];
  let score = 0.6;
  if (rule?.prefer.includes(silhouette as never)) score = 1;
  else if (rule?.avoid.includes(silhouette as never)) score = 0.15;

  if (band === 'petite') {
    if (silhouette === 'high_waist') score += 0.15;
    if (silhouette === 'oversized') score -= 0.2;
    if (item.length === 'midi') score -= 0.05;
  } else if (band === 'tall') {
    if (item.length === 'maxi' || silhouette === 'wide_leg') score += 0.1;
  }
  return Math.max(0, Math.min(1, score));
}

/** How well two colors sit together, from 0 to 1. */
export function colorPairScore(a: ColorKey, b: ColorKey): number {
  if (a === b) return 0.85;
  const hueA = COLORS[a].hue;
  const hueB = COLORS[b].hue;
  if (hueA === null || hueB === null) return 0.9;
  const distance = Math.min(Math.abs(hueA - hueB), 360 - Math.abs(hueA - hueB));
  if (distance <= 45) return 0.8;   // analogous
  if (distance >= 150) return 0.75; // complementary
  if (distance >= 105) return 0.55; // triadic
  return 0.4;
}

function harmony(colors: ColorKey[]): number {
  if (colors.length < 2) return 0.85;
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      total += colorPairScore(colors[i], colors[j]);
      pairs++;
    }
  }
  // More than two strong colors at once tends to look busy.
  const accents = new Set(colors.filter((color) => COLORS[color].hue !== null)).size;
  return total / pairs - Math.max(0, accents - 2) * 0.2;
}

function formalityCoherence(items: CatalogItem[]): number {
  if (items.length < 2) return 1;
  const levels = items.map((item) => item.formality);
  return 1 - Math.min(1, (Math.max(...levels) - Math.min(...levels)) / 4);
}

/** Stable pseudo-random value in [0, 1) for a seed and product. */
function jitter(seed: number, id: string): number {
  let hash = seed | 0;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 2654435761);
  return ((hash ^ (hash >>> 15)) >>> 0) / 4294967296;
}

function itemScore(item: CatalogItem, slot: Slot, request: StyleRequest, palette: Palette, band: HeightBand): number {
  const skin = skinScore(item.color, palette);
  const fit = fitScore(item, request.bodyShape, band);
  const [skinWeight, fitWeight] = slot.nearFace ? [0.55, 0.45] : [0.3, 0.7];
  const recent = request.recentProductIds?.has(item.id) ? 0.25 : 0;
  return skin * skinWeight + fit * fitWeight - recent + jitter(request.seed ?? 0, item.id) * 0.06;
}

function eligible(item: CatalogItem, slot: Slot, request: StyleRequest): boolean {
  if (item.category !== slot.category || item.section !== request.section) return false;
  if (!item.occasions.includes(request.occasion)) return false;
  if (request.modest && MODEST_CATEGORIES.includes(item.category) && !item.modest) return false;
  return true;
}

interface Candidate {
  item: CatalogItem;
  score: number;
}

interface State {
  picks: { slot: Slot; candidate: Candidate }[];
  cost: number;
}

function stateScore(state: State, template: Template, budgetMinor: number, band: HeightBand): number {
  const picks = state.picks;
  const weight = picks.reduce((sum, pick) => sum + pick.slot.weight, 0);
  const pieces = picks.reduce((sum, pick) => sum + pick.candidate.score * pick.slot.weight, 0) / weight;
  const items = picks.map((pick) => pick.candidate.item);
  const colors = items.map((item) => item.color);

  const ratio = state.cost / budgetMinor;
  const budgetFit = ratio >= 0.5 ? 1 : ratio / 0.5;
  const missing = template.slots.filter((slot) => !picks.some((pick) => pick.slot === slot)).length;

  let score = pieces * 0.55 + harmony(colors) * 0.25 + formalityCoherence(items) * 0.12 + budgetFit * 0.08;
  score -= missing * 0.04;

  // One color head to toe draws a long line, which helps shorter frames.
  if (band === 'petite') {
    const garments = items.filter((item) => ['top', 'bottom', 'outerwear'].includes(item.category));
    if (garments.length >= 2 && new Set(garments.map((item) => item.color)).size === 1) score += 0.04;
  }
  return score;
}

function candidatesFor(
  slot: Slot, catalog: CatalogItem[], request: StyleRequest, palette: Palette, band: HeightBand,
): Candidate[] {
  const all = catalog
    .filter((item) => eligible(item, slot, request))
    .map((item) => ({ item, score: itemScore(item, slot, request, palette, band) }));
  const best = [...all].sort((a, b) => b.score - a.score).slice(0, TOP_BY_SCORE);
  // Always keep the cheapest pieces, or a tight budget could look impossible.
  const cheapest = [...all].sort((a, b) => a.item.priceMinor - b.item.priceMinor).slice(0, CHEAPEST_KEPT);
  return [...new Map([...best, ...cheapest].map((candidate) => [candidate.item.id, candidate])).values()];
}

function search(template: Template, candidates: Map<Slot, Candidate[]>, request: StyleRequest, band: HeightBand) {
  const budget = request.budgetMinor;
  const cheapest = (slot: Slot) => Math.min(...(candidates.get(slot) ?? []).map((c) => c.item.priceMinor));
  // Money that must stay available for the required slots still to come.
  const reserved: number[] = new Array(template.slots.length + 1).fill(0);
  for (let i = template.slots.length - 1; i >= 0; i--) {
    reserved[i] = reserved[i + 1] + (template.slots[i].required ? cheapest(template.slots[i]) : 0);
  }

  let beam: State[] = [{ picks: [], cost: 0 }];
  template.slots.forEach((slot, index) => {
    const next: State[] = [];
    for (const state of beam) {
      if (!slot.required) next.push(state);
      for (const candidate of candidates.get(slot) ?? []) {
        const cost = state.cost + candidate.item.priceMinor;
        if (cost + reserved[index + 1] > budget) continue;
        next.push({ picks: [...state.picks, { slot, candidate }], cost });
      }
    }
    beam = next
      .map((state) => ({ state, score: state.picks.length ? stateScore(state, template, budget, band) : 0 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, BEAM_WIDTH)
      .map(({ state }) => state);
  });

  let winner: { state: State; score: number } | null = null;
  for (const state of beam) {
    if (state.picks.length === 0) continue;
    const score = stateScore(state, template, budget, band);
    if (!winner || score > winner.score) winner = { state, score };
  }
  return winner;
}

/** Other pieces for each slot that keep the look inside the budget. */
function alternativesFor(state: State, candidates: Map<Slot, Candidate[]>, budgetMinor: number) {
  const result: Record<string, string[]> = {};
  for (const pick of state.picks) {
    const others = state.picks.filter((other) => other !== pick).map((other) => other.candidate.item.color);
    result[pick.slot.slot] = (candidates.get(pick.slot) ?? [])
      .filter((c) => c.item.id !== pick.candidate.item.id)
      .filter((c) => state.cost - pick.candidate.item.priceMinor + c.item.priceMinor <= budgetMinor)
      .map((c) => ({ id: c.item.id, score: c.score + harmony([...others, c.item.color]) * 0.5 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((c) => c.id);
  }
  return result;
}

/**
 * Rough clothing size. Height and weight alone cannot give a true size, so the
 * customer always sees this as a starting point, never as a measurement.
 */
export function sizeHint(section: Section, heightCm: number, weightKg: number): string {
  const bmi = weightKg / (heightCm / 100) ** 2;
  const steps = section === 'women' ? [18.5, 21.5, 24.5, 28, 32] : [20, 23, 26, 29.5, 33];
  const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const index = steps.findIndex((limit) => bmi < limit);
  return sizes[index === -1 ? sizes.length - 1 : index];
}

/** Why the main color works. Rebuilt whenever the main piece is swapped. */
export function skinReason(color: ColorKey, skinDepth: number, undertone: Undertone) {
  const palette = PALETTES[`${depthGroup(skinDepth)}_${undertone}`];
  const info = COLORS[color];
  const flattering = palette.best.includes(color) || palette.good.includes(color);
  const note = UNDERTONE_NOTE[undertone];
  return {
    key: 'skin',
    ar: flattering ? `اللون ${info.ar} يناسب بشرتك. ${note.ar}` : note.ar,
    en: flattering ? `${capitalize(info.en)} suits your skin. ${note.en}` : note.en,
  };
}

function explain(state: State, request: StyleRequest, band: HeightBand) {
  const reasons: LookResult['reasons'] = [];
  const hero = [...state.picks].sort((a, b) => b.slot.weight - a.slot.weight)[0].candidate.item;

  reasons.push(skinReason(hero.color, request.skinDepth, request.undertone));

  const rule = BODY_RULES[request.bodyShape];
  if (rule) reasons.push({ key: 'body', ...rule.tip });

  const heightTip = HEIGHT_TIP[band];
  if (heightTip) reasons.push({ key: 'height', ...heightTip });

  reasons.push({
    key: 'occasion',
    ar: `اخترنا كل قطعة لتناسب مناسبة: ${request.occasionName.ar}`,
    en: `Every piece was chosen for this occasion: ${request.occasionName.en}`,
  });
  return reasons;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The lowest total that could make a complete look for this request. */
function lowestPossibleTotal(templates: Template[], catalog: CatalogItem[], request: StyleRequest): number | null {
  let lowest: number | null = null;
  for (const template of templates) {
    let total = 0;
    let possible = true;
    for (const slot of template.slots.filter((candidate) => candidate.required)) {
      const prices = catalog.filter((item) => eligible(item, slot, request)).map((item) => item.priceMinor);
      if (prices.length === 0) {
        possible = false;
        break;
      }
      total += Math.min(...prices);
    }
    if (possible && (lowest === null || total < lowest)) lowest = total;
  }
  return lowest;
}

/** Builds the best complete look that fits the request. */
export function recommend(catalog: CatalogItem[], request: StyleRequest): StyleOutcome {
  const palette = PALETTES[`${depthGroup(request.skinDepth)}_${request.undertone}`];
  const band = heightBand(request.section, request.heightCm);
  const templates = TEMPLATES.filter(
    (template) => template.section === request.section && (!template.modestOnly || request.modest),
  );

  let best: { template: Template; state: State; score: number; candidates: Map<Slot, Candidate[]> } | null = null;
  for (const template of templates) {
    const candidates = new Map(
      template.slots.map((slot) => [slot, candidatesFor(slot, catalog, request, palette, band)]),
    );
    if (template.slots.some((slot) => slot.required && candidates.get(slot)!.length === 0)) continue;
    const found = search(template, candidates, request, band);
    if (found && (!best || found.score > best.score)) best = { template, candidates, ...found };
  }

  if (!best) return { ok: false, minBudgetMinor: lowestPossibleTotal(templates, catalog, request) };

  const { state, template } = best;
  return {
    ok: true,
    look: {
      templateId: template.id,
      items: state.picks.map((pick) => ({ slot: pick.slot.slot, item: pick.candidate.item })),
      totalMinor: state.cost,
      score: Math.round(best.score * 1000) / 1000,
      sizeHint: sizeHint(request.section, request.heightCm, request.weightKg),
      reasons: explain(state, request, band),
      alternatives: alternativesFor(state, best.candidates, request.budgetMinor),
    },
  };
}
