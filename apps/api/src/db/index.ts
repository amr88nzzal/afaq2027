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
}

export type Db = Kysely<Database>;

// bigint (معرّف سجل التدقيق) يعود نصاً، وهذا يكفي للعرض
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
