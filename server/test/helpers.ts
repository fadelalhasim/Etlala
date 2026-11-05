import { buildApp } from '../src/app.ts';
import { createAdmin } from '../src/cli/admin.ts';
import { loadConfig } from '../src/config.ts';
import { createContext } from '../src/context.ts';
import { seedDemoCatalog } from '../src/db/demoCatalog.ts';

export const PROFILE = {
  section: 'women', skinDepth: 3, undertone: 'warm', bodyShape: 'pear', heightCm: 165, weightKg: 62, modest: false,
};

export async function setup(env: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: 'test', DB_PATH: ':memory:', JWT_SECRET: 'x'.repeat(40), AUTH_RATE_LIMIT: '1000', ...env,
  } as NodeJS.ProcessEnv);
  const ctx = createContext(config);
  seedDemoCatalog(ctx.db);
  const app = await buildApp(ctx);

  const api = async (method: string, url: string, token?: string, payload?: unknown, headers: Record<string, string> = {}) => {
    const response = await app.inject({
      method: method as 'GET',
      url,
      payload: payload as object,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    });
    return { status: response.statusCode, body: response.body ? safeJson(response.body) : null, headers: response.headers };
  };

  let counter = 0;
  const newUser = async (withProfile = true) => {
    const email = `user${++counter}@example.test`;
    const { body } = await api('POST', '/v1/auth/register', undefined, { email, password: 'correct horse', currency: 'SAR' });
    if (withProfile) await api('PUT', '/v1/me/profile', body.token, PROFILE);
    return { token: body.token as string, id: body.user.id as string, email };
  };

  const adminCookie = async () => {
    await createAdmin(ctx.db, 'admin@example.test', 'admin-password');
    const response = await app.inject({
      method: 'POST', url: '/admin/api/login', payload: { email: 'admin@example.test', password: 'admin-password' },
    });
    return response.headers['set-cookie'] as string;
  };

  return { ctx, app, api, newUser, adminCookie };
}

function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
