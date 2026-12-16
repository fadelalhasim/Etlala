import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { shopSettings } from './rentals.ts';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * The shop's page. Chat apps do not run scripts, so the name and picture
 * they show for a shared item have to be in the page the server sends.
 */
export function shareTags(ctx: AppContext, query: { item?: unknown }) {
  const { publicUrl } = ctx.config;
  const shop = shopSettings(ctx).name;
  const item = typeof query.item === 'string'
    ? ctx.db.get<{ id: string; name: string; version: number }>(
      'SELECT id, name, version FROM items WHERE id = ? AND visible = 1 AND frames > 0', query.item,
    )
    : undefined;
  const tags: [string, string][] = [
    ['og:type', 'website'], ['og:site_name', shop], ['og:title', item ? `${item.name} | ${shop}` : shop],
    ['og:description', 'شاهديه من كل الجهات واحجزيه لموعدك.'],
    ['og:url', item ? `${publicUrl}/?item=${item.id}` : `${publicUrl}/`], ['og:locale', 'ar_AR'],
  ];
  if (item) tags.push(['og:image', `${publicUrl}/media/${item.id}/${item.version}/0.jpg`], ['twitter:card', 'summary_large_image']);
  const meta = tags.map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escape(value)}" />`);
  return [`<title>${escape(item ? `${item.name} | ${shop}` : shop)}</title>`, ...meta].join('\n    ');
}

export function sharePage(app: FastifyInstance, ctx: AppContext, dist: string) {
  const page = readFileSync(join(dist, 'index.html'), 'utf8');
  app.get<{ Querystring: { item?: unknown } }>('/', (request, reply) =>
    reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(page.replace('<!--share-->', () => shareTags(ctx, request.query))),
  );
}
