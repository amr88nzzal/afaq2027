import { hash, verify } from '@node-rs/argon2';
import { MIN_PASSWORD_LENGTH } from '@afaq/shared';

// argon2id بمعاملات OWASP
const OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (plain: string): Promise<string> => hash(plain, OPTS);

export const verifyPassword = async (hashed: string, plain: string): Promise<boolean> => {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
};

/** هاش ثابت لمقارنة وهمية حين لا يوجد الحساب، فلا يكشف التوقيت وجوده */
let dummyHash: Promise<string> | undefined;
export const dummyVerify = async (plain: string): Promise<void> => {
  dummyHash ??= hashPassword('afaq-dummy-password-for-timing');
  await verifyPassword(await dummyHash, plain);
};

const COMMON = new Set([
  'password123',
  'password1234',
  'passw0rd123',
  '1234567890',
  '0123456789',
  '12345678910',
  '123456789012',
  'qwertyuiop',
  'qwerty12345',
  'qwerty123456',
  '1q2w3e4r5t',
  '1qaz2wsx3edc',
  'iloveyou123',
  'admin12345',
  'administrator',
  'welcome123',
  'letmein1234',
  'abc1234567',
  'abcd123456',
  'changeme123',
  'p@ssw0rd123',
  'afaq123456',
  'afaq12345678',
]);

export type PasswordProblem = 'too_short' | 'common' | 'contains_email';

/** سياسة كلمة المرور: ≥10 أحرف، ليست شائعة أو حرفاً مكرراً، ولا تحتوي البريد */
export const checkPasswordPolicy = (plain: string, email?: string): PasswordProblem | null => {
  if (plain.length < MIN_PASSWORD_LENGTH) return 'too_short';
  const lower = plain.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(plain)) return 'common';
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return 'contains_email';
  return null;
};
