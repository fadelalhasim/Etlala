import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { now } from '../db/index.ts';
import { getSetting } from '../db/reference.ts';
import { BODY_SHAPES, type Section } from '../engine/data.ts';
import { DUMMY_HASH, hashPassword, resetCode, sha256, signToken, verifyPassword, verifyToken } from '../lib/security.ts';
import { addCredits, creditBalance } from '../services/credits.ts';
import { deleteStoreCustomer } from '../services/storePurchases.ts';

const SESSION_LIFETIME = '30d';
const RESET_MINUTES = 15;
const RESET_MAX_ATTEMPTS = 5;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string | null;
  language: 'ar' | 'en';
  currency: string;
  token_version: number;
}

interface ProfileRow {
  section: Section;
  skin_depth: number;
  undertone: string;
  body_shape: string;
  height_cm: number;
  weight_kg: number;
  modest: number;
}

export function userGuard(ctx: AppContext) {
  return async (request: FastifyRequest) => {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const claims = token ? await verifyToken(token, ctx.config.jwtSecret, 'app') : null;
    const user = claims && ctx.db.get<{ token_version: number }>('SELECT token_version FROM users WHERE id = ?', claims.sub);
    if (!claims || !user || user.token_version !== claims.tv) throw new ApiError(401, 'unauthorized');
    request.userId = claims.sub;
  };
}

const email = { type: 'string', format: 'email', maxLength: 254 };
const password = { type: 'string', minLength: 8, maxLength: 200 };

export function accountRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, config } = ctx;
  const guard = userGuard(ctx);
  const limited = { rateLimit: { max: config.authRateLimit, timeWindow: '1 minute' } };

  const session = (user: Pick<UserRow, 'id' | 'token_version'>) =>
    signToken({ sub: user.id, tv: user.token_version, aud: 'app' }, config.jwtSecret, SESSION_LIFETIME);

  const me = (userId: string) => {
    const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', userId)!;
    const profile = db.get<ProfileRow>('SELECT * FROM profiles WHERE user_id = ?', userId);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      language: user.language,
      currency: user.currency,
      credits: creditBalance(db, userId),
      profile: profile
        ? {
            section: profile.section,
            skinDepth: profile.skin_depth,
            undertone: profile.undertone,
            bodyShape: profile.body_shape,
            heightCm: profile.height_cm,
            weightKg: profile.weight_kg,
            modest: profile.modest === 1,
          }
        : null,
    };
  };

  app.post<{ Body: { email: string; password: string; name?: string; language?: 'ar' | 'en'; currency?: string } }>(
    '/v1/auth/register',
    {
      config: limited,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: {
            email,
            password,
            name: { type: 'string', maxLength: 80 },
            language: { enum: ['ar', 'en'] },
            currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          },
        },
      },
    },
    async (request, reply) => {
      const { body } = request;
      if (db.get('SELECT id FROM users WHERE email = ?', body.email)) throw new ApiError(409, 'email_taken');
      const currency = db.get('SELECT code FROM currencies WHERE code = ? AND active = 1', body.currency ?? 'SAR')
        ? body.currency ?? 'SAR'
        : 'SAR';

      const id = randomUUID();
      const passwordHash = await hashPassword(body.password);
      db.tx(() => {
        db.run(
          'INSERT INTO users (id, email, password_hash, name, language, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id, body.email, passwordHash, body.name?.trim() || null, body.language ?? 'ar', currency, now(),
        );
        const free = Number(getSetting(db, 'free_credits', '0'));
        if (free > 0) addCredits(db, id, free, 'signup', id);
      });
      reply.code(201);
      return { token: await session({ id, token_version: 0 }), user: me(id) };
    },
  );

  app.post<{ Body: { email: string; password: string } }>(
    '/v1/auth/login',
    {
      config: limited,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          properties: { email: { type: 'string', maxLength: 254 }, password: { type: 'string', maxLength: 200 } },
        },
      },
    },
    async (request) => {
      const user = db.get<UserRow>('SELECT * FROM users WHERE email = ?', request.body.email);
      const valid = await verifyPassword(request.body.password, user?.password_hash ?? DUMMY_HASH);
      if (!user || !valid) throw new ApiError(401, 'invalid_credentials');
      return { token: await session(user), user: me(user.id) };
    },
  );

  const hashCode = (userId: string, code: string) => sha256(`${config.jwtSecret}:${userId}:${code}`);

  app.post<{ Body: { email: string } }>(
    '/v1/auth/forgot',
    {
      config: { rateLimit: { max: Math.min(5, config.authRateLimit), timeWindow: '1 minute' } },
      schema: { body: { type: 'object', required: ['email'], properties: { email } } },
    },
    async (request) => {
      const user = db.get<UserRow>('SELECT * FROM users WHERE email = ?', request.body.email);
      if (user) {
        const code = resetCode();
        const expires = new Date(Date.now() + RESET_MINUTES * 60_000).toISOString();
        db.run(
          `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)
           ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`,
          user.id, hashCode(user.id, code), expires,
        );
        const arabic = user.language === 'ar';
        await ctx.mailer({
          to: user.email,
          subject: arabic ? `رمز استعادة كلمة المرور في ${config.brandAr}` : `Your ${config.brandEn} password reset code`,
          text: arabic
            ? `رمز الاستعادة هو ${code}. صلاحيته ${RESET_MINUTES} دقيقة. إذا لم تطلبه فتجاهل هذه الرسالة.`
            : `Your reset code is ${code}. It is valid for ${RESET_MINUTES} minutes. If you did not ask for it, ignore this email.`,
        }).catch((error) => request.log.error({ error }, 'Could not send the reset email'));
      }
      // The same answer either way, so this cannot reveal who has an account.
      return { ok: true };
    },
  );

  app.post<{ Body: { email: string; code: string; password: string } }>(
    '/v1/auth/reset',
    {
      config: limited,
      schema: {
        body: {
          type: 'object',
          required: ['email', 'code', 'password'],
          properties: { email, code: { type: 'string', pattern: '^[0-9]{6}$' }, password },
        },
      },
    },
    async (request) => {
      const { body } = request;
      const user = db.get<UserRow>('SELECT * FROM users WHERE email = ?', body.email);
      const reset = user && db.get<{ code_hash: string; expires_at: string; attempts: number }>(
        'SELECT * FROM password_resets WHERE user_id = ?', user.id,
      );
      if (!user || !reset || reset.expires_at < now() || reset.attempts >= RESET_MAX_ATTEMPTS) {
        throw new ApiError(400, 'invalid_code');
      }
      if (reset.code_hash !== hashCode(user.id, body.code)) {
        db.run('UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?', user.id);
        throw new ApiError(400, 'invalid_code');
      }
      const passwordHash = await hashPassword(body.password);
      db.tx(() => {
        db.run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', passwordHash, user.id);
        db.run('DELETE FROM password_resets WHERE user_id = ?', user.id);
      });
      return { token: await session({ id: user.id, token_version: user.token_version + 1 }), user: me(user.id) };
    },
  );

  app.get('/v1/me', { preHandler: guard }, async (request) => me(request.userId));

  app.patch<{ Body: { name?: string; language?: 'ar' | 'en'; currency?: string } }>(
    '/v1/me',
    {
      preHandler: guard,
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', maxLength: 80 },
            language: { enum: ['ar', 'en'] },
            currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          },
        },
      },
    },
    async (request) => {
      const { name, language, currency } = request.body;
      if (currency && !db.get('SELECT code FROM currencies WHERE code = ? AND active = 1', currency)) {
        throw new ApiError(400, 'invalid_currency');
      }
      db.run(
        `UPDATE users SET name = COALESCE(?, name), language = COALESCE(?, language), currency = COALESCE(?, currency) WHERE id = ?`,
        name?.trim() ?? null, language ?? null, currency ?? null, request.userId,
      );
      return me(request.userId);
    },
  );

  app.put<{
    Body: {
      section: Section; skinDepth: number; undertone: string; bodyShape: string;
      heightCm: number; weightKg: number; modest?: boolean;
    };
  }>(
    '/v1/me/profile',
    {
      preHandler: guard,
      schema: {
        body: {
          type: 'object',
          required: ['section', 'skinDepth', 'undertone', 'bodyShape', 'heightCm', 'weightKg'],
          additionalProperties: false,
          properties: {
            section: { enum: ['women', 'men'] },
            skinDepth: { type: 'integer', minimum: 1, maximum: 6 },
            undertone: { enum: ['warm', 'cool', 'neutral'] },
            bodyShape: { type: 'string', maxLength: 30 },
            heightCm: { type: 'integer', minimum: 120, maximum: 230 },
            weightKg: { type: 'integer', minimum: 30, maximum: 250 },
            modest: { type: 'boolean' },
          },
        },
      },
    },
    async (request) => {
      const { body, userId } = request;
      if (!BODY_SHAPES[body.section].includes(body.bodyShape)) throw new ApiError(400, 'invalid_body_shape');
      db.run(
        `INSERT INTO profiles (user_id, section, skin_depth, undertone, body_shape, height_cm, weight_kg, modest, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET
           section = excluded.section, skin_depth = excluded.skin_depth, undertone = excluded.undertone,
           body_shape = excluded.body_shape, height_cm = excluded.height_cm, weight_kg = excluded.weight_kg,
           modest = excluded.modest, updated_at = excluded.updated_at`,
        userId, body.section, body.skinDepth, body.undertone, body.bodyShape, body.heightCm, body.weightKg,
        body.modest ? 1 : 0, now(),
      );
      return me(userId);
    },
  );

  /** Permanently removes the account, measurements and looks. Required by the app stores. */
  app.delete<{ Body: { password: string } }>(
    '/v1/me',
    {
      preHandler: guard,
      config: limited,
      schema: { body: { type: 'object', required: ['password'], properties: { password: { type: 'string', maxLength: 200 } } } },
    },
    async (request, reply) => {
      const user = db.get<UserRow>('SELECT * FROM users WHERE id = ?', request.userId)!;
      if (!(await verifyPassword(request.body.password, user.password_hash))) throw new ApiError(401, 'invalid_credentials');
      db.run('DELETE FROM users WHERE id = ?', user.id);
      await deleteStoreCustomer(ctx, user.id);
      reply.code(204);
    },
  );
}
