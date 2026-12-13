import { createHash, randomUUID } from 'node:crypto';
import {
  MAX_DOCUMENTS_PER_STUDENT,
  type DocumentCategory,
  type DocumentMime,
  type DocumentRow,
} from '@afaq/shared';
import type { Ctx } from '../../db/context.js';
import { AppError } from '../../shared/errors.js';
import { cleanFileName, validateDocument, type FileStore } from '../../shared/files.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'العنصر غير موجود');

export const needStore = (store: FileStore | undefined): FileStore => {
  if (!store) throw new AppError('STORAGE_NOT_CONFIGURED', 503, 'تخزين الملفات غير مهيّأ');
  return store;
};

/** الطالب يحذف ما رفعه بنفسه؛ الموظف (بصلاحية الإدارة) يحذف أي مستند */
const canDelete = (ctx: Ctx, uploadedBy: string | null) =>
  ctx.actor.kind === 'staff' || (uploadedBy !== null && uploadedBy === ctx.actor.userId);

export const listDocuments = async (
  ctx: Ctx,
  by: { studentId?: string; applicationId?: string },
): Promise<DocumentRow[]> => {
  const rows = await ctx.trx
    .selectFrom('documents')
    .select([
      'id',
      'studentId',
      'applicationId',
      'category',
      'originalName',
      'mimeType',
      'sizeBytes',
      'uploadedBy',
      'uploadedByKind',
      'uploadedByName',
      'createdAt',
    ])
    .$if(!!by.studentId, (q) => q.where('studentId', '=', by.studentId!))
    .$if(!!by.applicationId, (q) => q.where('applicationId', '=', by.applicationId!))
    .orderBy('createdAt', 'desc')
    .execute();
  return rows.map(({ uploadedBy, ...r }) => ({
    ...r,
    category: r.category as DocumentCategory,
    mimeType: r.mimeType as DocumentMime,
    canDelete: canDelete(ctx, uploadedBy),
    createdAt: new Date(r.createdAt).toISOString(),
  }));
};

/**
 * يحفظ مستنداً للطالب (واختيارياً لطلب من طلباته). النوع من توقيع البايتات،
 * والملف يُكتب مشفّراً قبل الإدراج ويُحذف إن فشل الإدراج.
 */
export const uploadDocument = async (
  ctx: Ctx,
  store: FileStore | undefined,
  input: {
    studentId: string;
    applicationId?: string;
    category: DocumentCategory;
    buffer: Buffer;
    fileName?: string;
  },
): Promise<DocumentRow> => {
  const files = needStore(store);
  const mime = validateDocument(input.buffer);
  const kind = ctx.actor.kind;
  if (kind !== 'staff' && kind !== 'student') throw notFound();

  const student = await ctx.trx
    .selectFrom('users')
    .select(['id', 'fullName'])
    .where('id', '=', input.studentId)
    .where('kind', '=', 'student')
    // لا مستندات جديدة لطالب مُسحت بياناته
    .where('erasedAt', 'is', null)
    .executeTakeFirst();
  if (!student) throw notFound();
  if (input.applicationId) {
    const app = await ctx.trx
      .selectFrom('applications')
      .select('id')
      .where('id', '=', input.applicationId)
      .where('studentId', '=', input.studentId)
      .executeTakeFirst();
    if (!app) throw notFound();
  }
  const count = await ctx.trx
    .selectFrom('documents')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('studentId', '=', input.studentId)
    .executeTakeFirstOrThrow();
  if (Number(count.n) >= MAX_DOCUMENTS_PER_STUDENT) {
    throw new AppError('TOO_MANY_DOCUMENTS', 409, 'بلغت الحد الأقصى لعدد المستندات', {
      max: MAX_DOCUMENTS_PER_STUDENT,
    });
  }
  const uploader =
    kind === 'student'
      ? student.fullName
      : ((
          await ctx.trx
            .selectFrom('users')
            .select('fullName')
            .where('id', '=', ctx.actor.userId ?? '')
            .executeTakeFirst()
        )?.fullName ?? '—');

  const storageKey = `${input.studentId}/${new Date().getUTCFullYear()}/${randomUUID()}`;
  const keyId = await files.put(storageKey, input.buffer);
  try {
    const row = await ctx.trx
      .insertInto('documents')
      .values({
        studentId: input.studentId,
        applicationId: input.applicationId ?? null,
        category: input.category,
        originalName: cleanFileName(input.fileName, mime),
        mimeType: mime,
        sizeBytes: input.buffer.length,
        sha256: createHash('sha256').update(input.buffer).digest('hex'),
        storageKey,
        keyId,
        uploadedBy: ctx.actor.userId ?? null,
        uploadedByKind: kind,
        uploadedByName: uploader,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return {
      id: row.id,
      studentId: row.studentId,
      applicationId: row.applicationId,
      category: row.category as DocumentCategory,
      originalName: row.originalName,
      mimeType: row.mimeType as DocumentMime,
      sizeBytes: row.sizeBytes,
      uploadedByKind: row.uploadedByKind,
      uploadedByName: row.uploadedByName,
      canDelete: true,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  } catch (err) {
    await files.delete(storageKey).catch(() => undefined);
    throw err;
  }
};

/** صف المستند للتنزيل؛ غير المرئي عبر RLS = 404 */
export const getDocumentForDownload = async (ctx: Ctx, id: string) => {
  const row = await ctx.trx
    .selectFrom('documents')
    .select(['id', 'studentId', 'originalName', 'mimeType', 'storageKey', 'keyId', 'sha256'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  return row;
};

/** يحذف الصف ويعيد مفتاح التخزين لحذف البايتات بعد نجاح المعاملة */
export const deleteDocument = async (ctx: Ctx, id: string): Promise<string> => {
  const row = await ctx.trx
    .selectFrom('documents')
    .select(['id', 'uploadedBy', 'storageKey'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!row) throw notFound();
  if (!canDelete(ctx, row.uploadedBy)) {
    throw new AppError('FORBIDDEN', 403, 'لا يمكنك حذف مستند رفعه فريق القبول');
  }
  await ctx.trx.deleteFrom('documents').where('id', '=', id).execute();
  return row.storageKey;
};
