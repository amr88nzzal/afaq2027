import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MAX_DOCUMENT_BYTES, type DocumentMime } from '@afaq/shared';
import { AppError } from './errors.js';

/**
 * تخزين المستندات: قرص محلي (مجلد UPLOAD_DIR على وحدة تخزين Docker) مع تشفير AES-256-GCM
 * لكل ملف. المفتاح خارج القاعدة وخارج المستودع (FILES_ENCRYPTION_KEYS)، ومعرّفه يُحفظ مع الصف
 * فيمكن تدوير المفاتيح لاحقاً دون إعادة تشفير فورية.
 * Local-disk document store, each file encrypted with AES-256-GCM.
 */
export type FileStore = {
  /** يشفّر ويحفظ؛ يعيد معرّف المفتاح المستخدم */
  put: (key: string, data: Buffer) => Promise<string>;
  get: (key: string, keyId: string) => Promise<Buffer>;
  /** حذف صامت إن لم يوجد الملف */
  delete: (key: string) => Promise<void>;
};

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAGIC = Buffer.from('AFQ1');

// المفاتيح يولّدها الخادم فقط: <uuid الطالب>/<سنة>/<uuid>؛ أي شيء آخر يُرفض (منع اجتياز المسار)
const SAFE_KEY = /^[0-9a-f-]{36}\/\d{4}\/[0-9a-f-]{36}$/;

/** "k2:BASE64,k1:BASE64" — الأول هو المفتاح الحالي للتشفير، والباقي لفك القديم */
export const parseFileKeys = (spec: string): { current: string; keys: Map<string, Buffer> } => {
  const keys = new Map<string, Buffer>();
  let current = '';
  for (const part of spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const idx = part.indexOf(':');
    const id = part.slice(0, idx);
    if (idx < 1 || !/^[A-Za-z0-9_-]{1,20}$/.test(id)) {
      throw new Error('FILES_ENCRYPTION_KEYS: expected id:base64[,id:base64]');
    }
    const key = Buffer.from(part.slice(idx + 1), 'base64');
    if (key.length !== KEY_BYTES) {
      throw new Error(`FILES_ENCRYPTION_KEYS[${id}]: key must be 32 bytes (base64)`);
    }
    keys.set(id, key);
    current ||= id;
  }
  if (!current) throw new Error('FILES_ENCRYPTION_KEYS is empty');
  return { current, keys };
};

export const encryptBytes = (key: Buffer, data: Buffer, aad: string): Buffer => {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, iv, body, cipher.getAuthTag()]);
};

export const decryptBytes = (key: Buffer, payload: Buffer, aad: string): Buffer => {
  if (
    payload.length < MAGIC.length + IV_BYTES + TAG_BYTES ||
    !payload.subarray(0, 4).equals(MAGIC)
  ) {
    throw new Error('invalid encrypted file');
  }
  const iv = payload.subarray(4, 4 + IV_BYTES);
  const tag = payload.subarray(payload.length - TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(payload.subarray(4 + IV_BYTES, payload.length - TAG_BYTES)),
    decipher.final(),
  ]);
};

export const createLocalFileStore = (root: string, keysSpec: string): FileStore => {
  const base = path.resolve(root);
  const { current, keys } = parseFileKeys(keysSpec);
  const resolve = (key: string): string => {
    if (!SAFE_KEY.test(key)) throw new Error('invalid storage key');
    return path.join(base, key);
  };
  return {
    put: async (key, data) => {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      // المفتاح جزء من AAD: لا يصلح نقل ملف مشفّر إلى مكان آخر
      await writeFile(file, encryptBytes(keys.get(current)!, data, key), { mode: 0o600 });
      return current;
    },
    get: async (key, keyId) => {
      const k = keys.get(keyId);
      if (!k) throw new AppError('FILE_KEY_MISSING', 500, 'مفتاح فك تشفير الملف غير متوفر');
      return decryptBytes(k, await readFile(resolve(key)), key);
    },
    delete: async (key) => {
      await rm(resolve(key), { force: true });
    },
  };
};

/** يحدد النوع من توقيع البايتات (لا يُوثق بترويسة العميل ولا بالامتداد) */
export const sniffDocumentType = (buf: Buffer): DocumentMime | null => {
  if (buf.length < 8) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  return null;
};

export const validateDocument = (buf: Buffer): DocumentMime => {
  if (!buf.length) throw new AppError('EMPTY_FILE', 400, 'الملف فارغ');
  if (buf.length > MAX_DOCUMENT_BYTES) {
    throw new AppError('FILE_TOO_LARGE', 413, 'حجم الملف يتجاوز 10 ميغابايت');
  }
  const mime = sniffDocumentType(buf);
  if (!mime)
    throw new AppError('FILE_TYPE_NOT_ALLOWED', 415, 'نوع الملف غير مسموح (PDF أو JPG أو PNG)');
  return mime;
};

const EXT: Record<DocumentMime, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
};

/** اسم للعرض فقط: بلا مسارات ولا محارف تحكم، وبامتداد يطابق النوع الحقيقي */
export const cleanFileName = (raw: string | undefined, mime: DocumentMime): string => {
  let name: string;
  try {
    name = decodeURIComponent(raw ?? '');
  } catch {
    name = '';
  }
  name = Array.from(name.normalize('NFC'))
    .map((ch) => (ch === '/' || ch === '\\' || ch.charCodeAt(0) < 32 || ch === '\u007f' ? '_' : ch))
    .join('')
    .trim()
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .slice(0, 180);
  return `${name || 'document'}${EXT[mime]}`;
};

/** ترويسة تنزيل آمنة لأي اسم (RFC 6266/5987) */
export const contentDisposition = (name: string): string => {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};
