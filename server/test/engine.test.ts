import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Db } from '../src/db/index.ts';
import { seedDemoCatalog } from '../src/db/demoCatalog.ts';
import { seedReference } from '../src/db/reference.ts';
import { BODY_SHAPES, MODEST_CATEGORIES, PALETTES, SECTIONS, UNDERTONES, type Section, type Undertone } from '../src/engine/data.ts';
import { colorPairScore, recommend, sizeHint, type CatalogItem, type StyleRequest } from '../src/engine/index.ts';

function catalog(): CatalogItem[] {
  const db = new Db(':memory:');
  seedReference(db);
  seedDemoCatalog(db);
  const rows = db.all<{
    id: string; section: Section; category: CatalogItem['category']; color: CatalogItem['color']; silhouette: string | null;
    length: string | null; formality: number; occasions: string; modest: number; price_minor: number;
  }>('SELECT * FROM products');
  db.close();
  return rows.map((row) => ({
    ...row, occasions: JSON.parse(row.occasions), modest: row.modest === 1, priceMinor: row.price_minor,
  }));
}

const items = catalog();
const OCCASIONS = ['casual', 'work', 'gathering', 'eid', 'wedding', 'evening', 'graduation', 'travel'];

const request = (overrides: Partial<StyleRequest> = {}): StyleRequest => ({
  section: 'women', skinDepth: 3, undertone: 'warm', bodyShape: 'hourglass', heightCm: 165, weightKg: 60, modest: false,
  occasion: 'work', occasionName: { ar: 'العمل', en: 'Work' }, budgetMinor: 300_000, ...overrides,
});

test('every profile and occasion gets a complete look inside the budget', () => {
  let looks = 0;
  for (const section of SECTIONS) {
    for (const bodyShape of BODY_SHAPES[section]) {
      for (const undertone of UNDERTONES) {
        for (const skinDepth of [1, 3, 5]) {
          for (const occasion of OCCASIONS) {
            for (const modest of section === 'women' ? [false, true] : [false]) {
              const budgetMinor = 400_000;
              const outcome = recommend(items, request({ section, bodyShape, undertone, skinDepth, occasion, modest, budgetMinor }));
              assert.ok(outcome.ok, `no look for ${section}/${bodyShape}/${undertone}/${skinDepth}/${occasion}/${modest}`);
              assert.ok(outcome.look.totalMinor <= budgetMinor);
              const sum = outcome.look.items.reduce((total, { item }) => total + item.priceMinor, 0);
              assert.equal(outcome.look.totalMinor, sum);
              assert.ok(outcome.look.items.some(({ slot }) => slot === 'shoes'), 'a look always has shoes');
              assert.ok(outcome.look.items.every(({ item }) => item.section === section && item.occasions.includes(occasion)));
              looks++;
            }
          }
        }
      }
    }
  }
  assert.ok(looks > 500);
});

test('the budget is a hard limit, and the minimum it reports really works', () => {
  for (const section of SECTIONS) {
    for (const occasion of OCCASIONS) {
      const base = { section, occasion, bodyShape: BODY_SHAPES[section][0] };
      const tooLow = recommend(items, request({ ...base, budgetMinor: 100 }));
      assert.equal(tooLow.ok, false);
      if (tooLow.ok) continue;
      assert.ok(tooLow.minBudgetMinor! > 100);

      const exact = recommend(items, request({ ...base, budgetMinor: tooLow.minBudgetMinor! }));
      assert.ok(exact.ok, `the reported minimum failed for ${section}/${occasion}`);
      assert.ok(exact.look.totalMinor <= tooLow.minBudgetMinor!);

      const justUnder = recommend(items, request({ ...base, budgetMinor: tooLow.minBudgetMinor! - 1 }));
      assert.equal(justUnder.ok, false);
    }
  }
});

test('alternatives never push the look over budget', () => {
  const budgetMinor = 150_000;
  const outcome = recommend(items, request({ budgetMinor }));
  assert.ok(outcome.ok);
  const byId = new Map(items.map((item) => [item.id, item]));
  for (const { slot, item } of outcome.look.items) {
    for (const id of outcome.look.alternatives[slot] ?? []) {
      const swapped = outcome.look.totalMinor - item.priceMinor + byId.get(id)!.priceMinor;
      assert.ok(swapped <= budgetMinor);
      assert.equal(byId.get(id)!.category, item.category);
    }
  }
});

test('modest looks only use modest garments', () => {
  for (const occasion of OCCASIONS) {
    const outcome = recommend(items, request({ modest: true, occasion }));
    assert.ok(outcome.ok);
    for (const { item } of outcome.look.items) {
      if (MODEST_CATEGORIES.includes(item.category)) assert.ok(item.modest, `${item.id} is not modest`);
    }
  }
});

test('skin tone changes the main color, and colors to avoid stay off the face', () => {
  const heroes = new Set<string>();
  for (const undertone of UNDERTONES as readonly Undertone[]) {
    for (const skinDepth of [1, 3, 5]) {
      const outcome = recommend(items, request({ undertone, skinDepth, occasion: 'wedding' }));
      assert.ok(outcome.ok);
      const hero = outcome.look.items[0].item;
      heroes.add(hero.color);
      const group = skinDepth <= 2 ? 'light' : skinDepth <= 4 ? 'medium' : 'deep';
      assert.ok(!PALETTES[`${group}_${undertone}`].avoid.includes(hero.color), `${hero.color} on ${group}_${undertone}`);
    }
  }
  assert.ok(heroes.size >= 4, `expected variety, got ${[...heroes]}`);
});

test('body shape steers the cut', () => {
  for (const occasion of ['work', 'wedding', 'eid']) {
    const outcome = recommend(items, request({ bodyShape: 'apple', occasion }));
    assert.ok(outcome.ok);
    const main = outcome.look.items[0].item;
    assert.notEqual(main.silhouette, 'fitted', `${occasion} gave a fitted main piece to an apple shape`);
  }
});

test('recent products make way for something new', () => {
  const first = recommend(items, request({ seed: 1 }));
  assert.ok(first.ok);
  const recentProductIds = new Set(first.look.items.map(({ item }) => item.id));
  const second = recommend(items, request({ seed: 2, recentProductIds }));
  assert.ok(second.ok);
  const repeats = second.look.items.filter(({ item }) => recentProductIds.has(item.id)).length;
  assert.ok(repeats < first.look.items.length);
});

test('color pairs follow basic color theory', () => {
  assert.ok(colorPairScore('navy', 'coral') > 0.85, 'neutrals go with everything');
  assert.ok(colorPairScore('coral', 'orange') > colorPairScore('orange', 'green'), 'neighbors beat clashes');
});

test('size hints grow with weight', () => {
  const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const small = sizes.indexOf(sizeHint('women', 165, 48));
  const large = sizes.indexOf(sizeHint('women', 165, 95));
  assert.ok(small < large);
  assert.equal(sizeHint('men', 180, 78), 'M');
});
