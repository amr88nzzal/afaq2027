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
  applicationEvents: ApplicationEventsTable;
  applicationMessages: ApplicationMessagesTable;
  documents: DocumentsTable;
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
