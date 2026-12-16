import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { isOpen, shopBySlug } from '../services/shops.ts';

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
  const tags: [string, string][] = [
    ['og:type', 'website'], ['og:site_name', site], ['og:title', title],
    ['og:description', shop ? 'شاهديها من كل الجهات واحجزيها لموعدك.' : 'مواقع لمحلات تأجير الفساتين والبدل.'],
    ['og:url', url], ['og:locale', 'ar_AR'],
  ];
  if (cover) tags.push(['og:image', `${publicUrl}/media/${cover.id}/${cover.version}/0.jpg`], ['twitter:card', 'summary_large_image']);
  const meta = tags.map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escape(value)}" />`);
  return [`<title>${escape(title)}</title>`, ...meta].join('\n    ');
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
