import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { UserKind } from '@afaq/shared';

export type AccessClaims = { userId: string; kind: UserKind; permissionsVersion: number };

const key = (secret: string) => new TextEncoder().encode(secret);
const ISSUER = 'afaq';

export const signAccessToken = (
  claims: AccessClaims,
  secret: string,
  ttlSeconds: number,
): Promise<string> =>
  new SignJWT({ k: claims.kind, pv: claims.permissionsVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key(secret));

/** يرجع null لأي توكن غير صالح أو منتهٍ */
export const verifyAccessToken = async (
  token: string,
  secret: string,
): Promise<AccessClaims | null> => {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
    });
    const kind = payload['k'];
    // توكن الخطوة الثنائية (aud) لا يصلح للوصول
    if (payload.aud !== undefined) return null;
    if (!payload.sub || (kind !== 'staff' && kind !== 'student')) return null;
    return { userId: payload.sub, kind, permissionsVersion: Number(payload['pv'] ?? 0) };
  } catch {
    return null;
  }
};

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export const generateOpaqueToken = (): { token: string; hash: string } => {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: sha256(token) };
};

/** كلمة مرور مؤقتة يقرؤها الإنسان (بلا أحرف ملتبسة) */
export const generateTempPassword = (): string => {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(14);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
};

const MFA_AUDIENCE = 'afaq-mfa';

/**
 * توكن قصير بين خطوتي الدخول (كلمة المرور ثم TOTP). لا يصلح توكن وصول (بلا k)،
 * ومربوط بإصدار الصلاحيات فيبطل إن تغيّر المستخدم أثناءها.
 */
export const signMfaToken = (userId: string, secret: string, ttlSeconds: number): Promise<string> =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setAudience(MFA_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key(secret));

export const verifyMfaToken = async (token: string, secret: string): Promise<string | null> => {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: MFA_AUDIENCE,
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
};
