import { describe, expect, it } from 'vitest';
import { checkFormToken, FORM_MAX_MS, FORM_MIN_MS, issueFormToken } from './inquiries.js';

describe('رمز النموذج العام', () => {
  const secret = 's'.repeat(40);
  const t0 = 1_800_000_000_000;

  it('صالح بين الحد الأدنى والأقصى فقط', () => {
    const token = issueFormToken(secret, t0);
    expect(checkFormToken(secret, token, t0 + 500)).toBe(false);
    expect(checkFormToken(secret, token, t0 + FORM_MIN_MS)).toBe(true);
    expect(checkFormToken(secret, token, t0 + FORM_MAX_MS + 1)).toBe(false);
  });

  it('التوقيع مربوط بالسر والوقت', () => {
    const token = issueFormToken(secret, t0);
    const [, sig] = token.split('.');
    expect(checkFormToken('o'.repeat(40), token, t0 + 5000)).toBe(false);
    expect(checkFormToken(secret, `${t0 - 60_000}.${sig}`, t0 + 5000)).toBe(false);
    expect(checkFormToken(secret, 'garbage', t0 + 5000)).toBe(false);
  });
});
