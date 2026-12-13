import { decryptBytes, encryptBytes, parseFileKeys } from './files.js';

/**
 * تشفير حقول صغيرة (سر TOTP) بمفاتيح FILES_ENCRYPTION_KEYS نفسها، مع ربط النص المشفّر
 * بسياقه (AAD) فلا يُنقل سر مستخدم إلى آخر. الصيغة: keyId:base64
 * Small-field encryption reusing the file keyring; ciphertext is bound to its context.
 */
export type SecretBox = {
  seal: (plain: string, context: string) => string;
  open: (sealed: string, context: string) => string;
};

export const createSecretBox = (keysSpec: string): SecretBox => {
  const { current, keys } = parseFileKeys(keysSpec);
  return {
    seal: (plain, context) =>
      `${current}:${encryptBytes(keys.get(current)!, Buffer.from(plain, 'utf8'), context).toString('base64')}`,
    open: (sealed, context) => {
      const idx = sealed.indexOf(':');
      const key = keys.get(sealed.slice(0, idx));
      if (idx < 1 || !key) throw new Error('unknown secret key id');
      return decryptBytes(key, Buffer.from(sealed.slice(idx + 1), 'base64'), context).toString(
        'utf8',
      );
    },
  };
};
