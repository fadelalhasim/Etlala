import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * The 3D website's page. Chat apps do not run scripts, so the name and picture
 * they show for a shared gown have to be in the page the server sends.
 */
export function shareTags(ctx: AppContext, query: { gown?: unknown; lang?: unknown }, hasImage: (id: string) => boolean) {
  const { publicUrl, brandAr, brandEn } = ctx.config;
  const en = query.lang === 'en';
  const brand = en ? brandEn : brandAr;
  const gown = typeof query.gown === 'string'
    ? ctx.db.get<{ id: string; name_ar: string; name_en: string }>('SELECT id, name_ar, name_en FROM gowns WHERE id = ? AND visible = 1', query.gown)
    : undefined;
  const title = gown ? `${en ? gown.name_en : gown.name_ar} | ${brand}` : en ? `${brand}: wedding and evening gowns in 3D` : `${brand}: فساتين أفراح وسهرة ثلاثية الأبعاد`;
  const about = en ? 'Turn it, lift its train and see it up close.' : 'أديريه بيدك وارفعي ذيله وشاهديه عن قرب.';
  const image = gown?.id ?? 'lujain';
  const tags: [string, string][] = [
    ['og:type', 'website'], ['og:site_name', brand], ['og:title', title], ['og:description', about],
    ['og:url', gown ? `${publicUrl}/?gown=${gown.id}` : `${publicUrl}/`], ['og:locale', en ? 'en_US' : 'ar_AR'],
  ];
  if (hasImage(image)) {
    tags.push(['og:image', `${publicUrl}/share/${image}.jpg`], ['og:image:width', '1200'], ['og:image:height', '630'], ['twitter:card', 'summary_large_image']);
  }
  return tags.map(([name, value]) => `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escape(value)}" />`).join('\n    ');
}

export function sharePage(app: FastifyInstance, ctx: AppContext, dist: string) {
  const page = readFileSync(join(dist, 'index.html'), 'utf8');
  app.get<{ Querystring: { gown?: unknown; lang?: unknown } }>('/', (request, reply) => {
    const tags = shareTags(ctx, request.query, (id) => existsSync(join(dist, 'share', `${id}.jpg`)));
    return reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(page.replace('<!--share-->', () => tags));
  });
}
