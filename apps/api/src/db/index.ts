import {
  CamelCasePlugin,
  Kysely,
  PostgresDialect,
  sql,
  type ColumnType,
  type Generated,
} from 'kysely';
import pg from 'pg';

type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;

export interface UsersTable {
  id: Generated<string>;
  kind: 'staff' | 'student';
  email: string;
  fullName: string;
  phone: string | null;
  passwordHash: string;
  status: Generated<'active' | 'disabled'>;
  mustChangePassword: Generated<boolean>;
  permissionsVersion: Generated<number>;
  failedLogins: Generated<number>;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  locale: Generated<'ar' | 'en'>;
  emailVerifiedAt: Date | null;
  privacyAcceptedAt: Date | null;
  privacyVersion: string | null;
  invitedAt: Date | null;
  totpSecret: string | null;
  totpEnabledAt: Date | null;
  // bigint يعود نصاً من pg
  totpLastStep: ColumnType<string | null, number | null, number | null>;
  erasureRequestedAt: Date | null;
  // يُضبط بالدالة erase_student فقط
  erasedAt: ColumnType<Date | null, never, never>;
  followUpsOptOutAt: Date | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RolesTable {
  id: Generated<string>;
  key: string;
  nameAr: string;
  nameEn: string;
  isSystem: Generated<boolean>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RolePermissionsTable {
  roleId: string;
  permission: string;
}

export interface UserRolesTable {
  userId: string;
  roleId: string;
}

export interface RefreshTokensTable {
  id: Generated<string>;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  replacedAt: Date | null;
  revokedAt: Date | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Timestamp;
}

export interface AuditLogsTable {
  id: Generated<string>;
  at: Timestamp;
  actorId: string | null;
  actorKind: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  requestId: string | null;
}

export interface CountriesTable {
  id: Generated<string>;
  code: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  isActive: Generated<boolean>;
  sortOrder: Generated<number>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UniversitiesTable {
  id: Generated<string>;
  countryCode: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  cityAr: string | null;
  cityEn: string | null;
  website: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  worldRanking: number | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  isPublished: Generated<boolean>;
  isFeatured: Generated<boolean>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ProgramsTable {
  id: Generated<string>;
  universityId: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  level: string;
  field: string;
  studyMode: Generated<string>;
  durationMonths: number | null;
  intakes: Generated<number[]>;
  tuitionFee: number | null;
  currency: string | null;
  // numeric يعود نصاً من pg
  ieltsOverall: ColumnType<string | null, number | null, number | null>;
  minGradePercent: number | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  isPublished: Generated<boolean>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StudentProfilesTable {
  userId: string;
  // date يعود نصاً (انظر ضبط المحلّل أدناه)
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string | null;
  residenceCountry: string | null;
  city: string | null;
  educationLevel: string | null;
  institution: string | null;
  gpa: string | null;
  graduationYear: number | null;
  englishTest: string | null;
  englishScore: ColumnType<string | null, number | null, number | null>;
  preferredLevel: string | null;
  about: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ApplicationsTable {
  id: Generated<string>;
  reference: Generated<string>;
  studentId: string;
  programId: string | null;
  programNameAr: string;
  programNameEn: string;
  programLevel: string;
  universityNameAr: string;
  universityNameEn: string;
  countryCode: string;
  intakeYear: number;
  intakeMonth: number;
  statement: string | null;
  status: Generated<string>;
  counselorId: string | null;
  submittedAt: Date | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ApplicationPostOfferTable {
  applicationId: string;
  // numeric يعود نصاً من pg
  depositAmount: ColumnType<string | null, number | null, number | null>;
  depositCurrency: string | null;
  depositDueOn: string | null;
  depositPaidOn: string | null;
  casNumber: string | null;
  casIssuedOn: string | null;
  visaReference: string | null;
  visaAppliedOn: string | null;
  visaBiometricsOn: string | null;
  visaDecisionOn: string | null;
  depositReminderAt: Date | null;
  updatedBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ApplicationEventsTable {
  id: Generated<string>;
  applicationId: string;
  actorId: string | null;
  actorKind: string;
  actorName: string;
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  createdAt: Timestamp;
}

export interface ApplicationMessagesTable {
  id: Generated<string>;
  applicationId: string;
  authorId: string | null;
  authorKind: 'staff' | 'student';
  authorName: string;
  body: string;
  isInternal: Generated<boolean>;
  createdAt: Timestamp;
}

export interface DocumentsTable {
  id: Generated<string>;
  studentId: string;
  applicationId: string | null;
  category: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageKey: string;
  keyId: string;
  uploadedBy: string | null;
  uploadedByKind: 'staff' | 'student';
  uploadedByName: string;
  createdAt: Timestamp;
}

export interface AccountTokensTable {
  id: Generated<string>;
  userId: string;
  purpose: 'password_reset' | 'email_verify' | 'invite';
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdBy: string | null;
  createdAt: Timestamp;
}

export interface TotpRecoveryCodesTable {
  id: Generated<string>;
  userId: string;
  codeHash: string;
  usedAt: Date | null;
  createdAt: Timestamp;
}

export interface TelegramLinksTable {
  userId: string;
  // bigint: يُقرأ نصاً ويُكتب رقماً أو نصاً
  chatId: ColumnType<string, string | number, string | number>;
  username: string | null;
  linkedAt: Timestamp;
}

export interface TelegramLinkCodesTable {
  codeHash: string;
  userId: string;
  expiresAt: Date;
  createdAt: Timestamp;
}

export interface NotificationOutboxTable {
  id: Generated<string>;
  /** null = زائر بلا حساب (to_email + to_locale) */
  userId: string | null;
  toEmail: string | null;
  toLocale: 'ar' | 'en' | null;
  channel: 'email' | 'telegram';
  template: string;
  payload: ColumnType<Record<string, unknown>, string, string>;
  status: Generated<'pending' | 'sent' | 'failed' | 'skipped'>;
  attempts: Generated<number>;
  nextAttemptAt: Timestamp;
  lastError: string | null;
  sentAt: Date | null;
  createdAt: Timestamp;
}

export interface InquiriesTable {
  id: Generated<string>;
  reference: Generated<string>;
  fullName: string;
  email: string;
  phone: string | null;
  residenceCountry: string | null;
  destination: string | null;
  studyLevel: string | null;
  message: string | null;
  source: 'contact_form' | 'booking' | 'staff';
  locale: Generated<'ar' | 'en'>;
  timezone: string | null;
  status: Generated<string>;
  closeReason: string | null;
  assignedTo: string | null;
  studentId: string | null;
  privacyAcceptedAt: Date | null;
  createdBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface InquiryNotesTable {
  id: Generated<string>;
  inquiryId: string;
  authorId: string | null;
  authorName: string;
  body: string;
  createdAt: Timestamp;
}

export interface CounselorAvailabilityTable {
  id: Generated<string>;
  counselorId: string;
  weekday: number;
  // time يعود نصاً HH:MM:SS
  startTime: string;
  endTime: string;
  timezone: string;
  createdAt: Timestamp;
}

export interface CounselorTimeOffTable {
  id: Generated<string>;
  counselorId: string;
  startsAt: Date | string;
  endsAt: Date | string;
  note: string | null;
  createdAt: Timestamp;
}

export interface MeetingsTable {
  id: Generated<string>;
  counselorId: string;
  counselorName: string;
  counselorTimezone: string | null;
  studentId: string | null;
  inquiryId: string | null;
  startsAt: Timestamp;
  endsAt: Timestamp;
  meetingUrl: string | null;
  topic: string | null;
  status: Generated<string>;
  cancelReason: string | null;
  bookedBy: 'visitor' | 'student' | 'staff';
  attendeeTimezone: string | null;
  sequence: Generated<number>;
  reminderDayAt: Date | null;
  reminderHourAt: Date | null;
  createdBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MediaTable {
  id: Generated<string>;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  altAr: string | null;
  altEn: string | null;
  uploadedBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MediaBlobsTable {
  mediaId: string;
  data: Buffer;
}

export interface PostsTable {
  id: Generated<string>;
  kind: 'page' | 'article';
  slug: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string | null;
  summaryEn: string | null;
  bodyAr: string | null;
  bodyEn: string | null;
  coverMediaId: string | null;
  isPublished: Generated<boolean>;
  publishedAt: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  updatedBy: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ContentBlocksTable {
  id: Generated<string>;
  key: string;
  titleAr: string | null;
  titleEn: string | null;
  bodyAr: string | null;
  bodyEn: string | null;
  mediaId: string | null;
  linkUrl: string | null;
  linkLabelAr: string | null;
  linkLabelEn: string | null;
  isActive: Generated<boolean>;
  sortOrder: Generated<number>;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SiteSettingsTable {
  key: string;
  value: ColumnType<unknown, string, string>;
  updatedBy: string | null;
  updatedAt: Timestamp;
}

export interface FollowUpsTable {
  id: Generated<string>;
  userId: string;
  kind: 'no_application' | 'draft_application';
  refId: string | null;
  step: number;
  sentAt: Timestamp;
}

/** أنواع الجداول؛ تُضاف مع كل مرحلة */
export interface Database {
  users: UsersTable;
  roles: RolesTable;
  rolePermissions: RolePermissionsTable;
  userRoles: UserRolesTable;
  refreshTokens: RefreshTokensTable;
  auditLogs: AuditLogsTable;
  countries: CountriesTable;
  universities: UniversitiesTable;
  programs: ProgramsTable;
  studentProfiles: StudentProfilesTable;
  applications: ApplicationsTable;
  applicationPostOffer: ApplicationPostOfferTable;
  applicationEvents: ApplicationEventsTable;
  applicationMessages: ApplicationMessagesTable;
  documents: DocumentsTable;
  accountTokens: AccountTokensTable;
  totpRecoveryCodes: TotpRecoveryCodesTable;
  telegramLinks: TelegramLinksTable;
  telegramLinkCodes: TelegramLinkCodesTable;
  notificationOutbox: NotificationOutboxTable;
  inquiries: InquiriesTable;
  inquiryNotes: InquiryNotesTable;
  counselorAvailability: CounselorAvailabilityTable;
  counselorTimeOff: CounselorTimeOffTable;
  meetings: MeetingsTable;
  media: MediaTable;
  mediaBlobs: MediaBlobsTable;
  posts: PostsTable;
  contentBlocks: ContentBlocksTable;
  siteSettings: SiteSettingsTable;
  followUps: FollowUpsTable;
}

export type Db = Kysely<Database>;

// bigint (معرّف سجل التدقيق) يعود نصاً، وهذا يكفي للعرض.
// date (1082) يعود نصاً YYYY-MM-DD بدل Date كي لا تزيحه المنطقة الزمنية
pg.types.setTypeParser(1082, (v: string) => v);

export const createDb = (connectionString: string, max = 10): Db =>
  new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max }) }),
    plugins: [new CamelCasePlugin()],
  });

/** فحص اتصال سريع لمسار /health/ready */
export const pingDb = async (db: Db): Promise<boolean> => {
  try {
    await sql`select 1`.execute(db);
    return true;
  } catch {
    return false;
  }
};
