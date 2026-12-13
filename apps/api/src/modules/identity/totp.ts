import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * TOTP وفق RFC 6238 (HMAC-SHA1، 6 أرقام، 30 ثانية) بلا مكتبات خارجية،
 * متوافق مع Google Authenticator وMicrosoft Authenticator و1Password.
 */
export const TOTP_PERIOD = 30;
export const TOTP_DIGITS = 6;
/** نافذة ±1 خطوة لتفاوت الساعة */
export const TOTP_WINDOW = 1;

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const base32Encode = (buf: Buffer): string => {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
};

export const base32Decode = (input: string): Buffer => {
  const clean = input.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};

/** سر جديد: 20 بايت (160 بت) كما توصي RFC 4226 */
export const generateTotpSecret = (): string => base32Encode(randomBytes(20));

export const hotp = (secret: string, counter: number): string => {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0xf;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS;
  return code.toString().padStart(TOTP_DIGITS, '0');
};

export const currentStep = (now = Date.now()): number => Math.floor(now / 1000 / TOTP_PERIOD);

/**
 * يتحقق من الرمز ويعيد الخطوة المقبولة، أو null. خطوة ≤ lastStep مرفوضة (منع إعادة الاستعمال).
 * Returns the accepted time step, or null; steps at or before lastStep are refused (replay).
 */
export const verifyTotp = (
  secret: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): number | null => {
  if (!/^\d{6}$/.test(code)) return null;
  const step = currentStep(now);
  for (let s = step - TOTP_WINDOW; s <= step + TOTP_WINDOW; s++) {
    if (lastStep !== null && s <= lastStep) continue;
    const expected = Buffer.from(hotp(secret, s));
    if (timingSafeEqual(expected, Buffer.from(code))) return s;
  }
  return null;
};

export const otpauthUrl = (secret: string, account: string, issuer: string): string => {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
};

const RC_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
/** رموز استرداد لمرة واحدة بصيغة xxxxx-xxxxx (~49 بت لكل رمز) */
export const generateRecoveryCodes = (count = 10): string[] =>
  Array.from({ length: count }, () => {
    const chars = Array.from(randomBytes(10), (b) => RC_ALPHABET[b % RC_ALPHABET.length]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
