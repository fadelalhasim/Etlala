import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { isOpen, logoUrl, shopBySlug } from '../services/shops.ts';

/** The lettering each shop can pick for its name, as named in the website's fonts. */
const FONT_NAMES = { ruqaa: "'Aref Ruqaa'", naskh: "'Amiri'", kufi: "'Reem Kufi'" };
const PLATFORM_COLOR = '#2a2320';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * A shop's page. Chat apps do not run scripts, so the name and picture
 * they show for a shared shop or item have to be in the page the server sends.
 */
export function shareTags(ctx: AppContext, slug: string | null, query: { item?: unknown }) {
  const { publicUrl, brandAr } = ctx.config;
  const shop = slug ? shopBySlug(ctx.db, slug) : undefined;
  const open = !!shop && isOpen(shop);
  const item = open && typeof query.item === 'string'
    ? ctx.db.get<{ id: string; name: string; version: number }>(
      'SELECT id, name, version FROM items WHERE id = ? AND shop_id = ? AND visible = 1 AND frames > 0', query.item, shop.id,
    )
    : undefined;
  const site = shop?.name ?? brandAr;
  const title = item ? `${item.name} | ${site}` : site;
  const url = shop ? `${publicUrl}/${shop.slug}${item ? `?item=${item.id}` : ''}` : `${publicUrl}/`;
  // Without a picture of its own, a shop shows its newest piece.
  const cover = item ?? (open
    ? ctx.db.get<{ id: string; version: number }>('SELECT id, version FROM items WHERE shop_id = ? AND visible = 1 AND frames > 0 ORDER BY sort, created_at DESC', shop.id)
    : undefined);
  const about = shop?.tagline || (shop ? 'عرض كل قطعة من كل الجهات، والطلب مباشرة من المحل.' : 'مواقع للمحلات تعرض بضاعتها من كل الجهات.');
  const tags: [string, string][] = [
    ['og:type', 'website'], ['og:site_name', site], ['og:title', title],
    ['description', about], ['og:description', about],
    ['og:url', url], ['og:locale', 'ar_AR'],
  ];
  const logo = shop && logoUrl(shop);
  if (cover) tags.push(['og:image', `${publicUrl}/media/${cover.id}/${cover.version}/0.jpg`], ['twitter:card', 'summary_large_image']);
  else if (logo) tags.push(['og:image', `${publicUrl}${logo}`]);
  const color = shop?.color ?? PLATFORM_COLOR;
  tags.push(['theme-color', color]);
  const meta = tags.map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escape(value)}" />`);
  // The shop's look is in the page from the start, so it never flashes the platform's colors first.
  const look = `<style>:root { --brand: ${color}; --display: ${FONT_NAMES[shop?.font ?? 'ruqaa']}, serif; }</style>`;
  const icon = `<link rel="icon" href="${escape(logo ?? '/icon.svg')}" />`;
  return [`<title>${escape(title)}</title>`, ...meta, icon, look].join('\n    ');
}

export function sharePage(app: FastifyInstance, ctx: AppContext, dist: string) {
  const page = readFileSync(join(dist, 'index.html'), 'utf8');
  const send = (slug: string | null, query: { item?: unknown }) => page.replace('<!--share-->', () => shareTags(ctx, slug, query));
  app.get<{ Querystring: { item?: unknown } }>('/', (request, reply) =>
    reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(send(null, request.query)));
  // Every shop lives at /<slug>. The page itself says when there is no such shop.
  app.get<{ Params: { slug: string }; Querystring: { item?: unknown } }>('/:slug', (request, reply) =>
    reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(send(request.params.slug.toLowerCase(), request.query)));
}
