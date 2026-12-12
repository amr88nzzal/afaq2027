-- Up Migration
-- المرحلة 2: المستخدمون (موظفون وطلاب)، الأدوار والصلاحيات، الجلسات، سجل التدقيق
-- Phase 2: users (staff and students), roles and permissions, sessions, audit log

-- دور التطبيق: يتصل به الـ API فتسري عليه سياسات RLS (كلمة المرور تُضبط في post-migrate)
-- App role: the API connects as it, so RLS applies (password is set by post-migrate)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'afaq_app') THEN
    CREATE ROLE afaq_app NOLOGIN;
  END IF;
END $$;

DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO afaq_app', current_database()); END $$;
GRANT USAGE ON SCHEMA public TO afaq_app;

-- سياق الطلب: app.user_id و app.kind (staff | student | system) تضبطه المعاملة
-- Request context set per transaction
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;
CREATE FUNCTION app_kind() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('app.kind', true), ''), 'anonymous')
$$;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('staff', 'student')),
  email citext NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 200),
  phone text,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  must_change_password boolean NOT NULL DEFAULT false,
  permissions_version integer NOT NULL DEFAULT 1,
  failed_logins integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_kind_idx ON users (kind, created_at DESC);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]{1,49}$'),
  name_ar text NOT NULL,
  name_en text NOT NULL,
  -- أدوار النظام لا تُحذف ولا تُعدَّل صلاحياتها (مدير النظام يملك كل شيء دائماً)
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE role_permissions (
  role_id uuid NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission ~ '^[a-z_]+\.[a-z_]+$'),
  PRIMARY KEY (role_id, permission)
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles (id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX user_roles_role_idx ON user_roles (role_id);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- سلسلة التدوير: إعادة استعمال توكن مُستبدَل تُبطل السلسلة كلها
  family_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  replaced_at timestamptz,
  revoked_at timestamptz,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_kind text,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  before jsonb,
  after jsonb,
  ip text,
  request_id text
);
CREATE INDEX audit_logs_at_idx ON audit_logs (at DESC);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity, entity_id);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id);

-- سجل التدقيق إضافة فقط: يُمنع التعديل والحذف لأي دور، حتى المالك
-- Audit log is append-only: update/delete are refused for every role, the owner included
CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END $$;
CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();

-- تدقيق تلقائي لتغييرات الصفوف؛ يُستثنى ما يمرَّر كمعاملات (مثل password_hash)
-- Row-change audit; columns passed as arguments are left out (e.g. password_hash)
CREATE FUNCTION audit_row_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  old_row jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  new_row jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  skip text;
  row_id text;
BEGIN
  FOREACH skip IN ARRAY coalesce(TG_ARGV::text[], '{}') LOOP
    old_row := old_row - skip;
    new_row := new_row - skip;
  END LOOP;
  IF TG_OP = 'UPDATE' AND old_row = new_row THEN
    RETURN NULL;
  END IF;
  row_id := coalesce(new_row ->> 'id', old_row ->> 'id',
                     new_row ->> 'user_id', old_row ->> 'user_id',
                     new_row ->> 'role_id', old_row ->> 'role_id');
  INSERT INTO audit_logs (actor_id, actor_kind, action, entity, entity_id, before, after, request_id)
  VALUES (app_user_id(), app_kind(), lower(TG_OP), TG_TABLE_NAME, row_id, old_row, new_row,
          nullif(current_setting('app.request_id', true), ''));
  RETURN NULL;
END $$;

CREATE TRIGGER users_audit AFTER INSERT OR UPDATE OR DELETE ON users FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('password_hash', 'failed_logins', 'locked_until',
                                    'last_login_at', 'updated_at', 'permissions_version');
CREATE TRIGGER roles_audit AFTER INSERT OR UPDATE OR DELETE ON roles FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER role_permissions_audit AFTER INSERT OR DELETE ON role_permissions FOR EACH ROW
  EXECUTE FUNCTION audit_row_change();
CREATE TRIGGER user_roles_audit AFTER INSERT OR DELETE ON user_roles FOR EACH ROW
  EXECUTE FUNCTION audit_row_change();

-- الصلاحيات الممنوحة لدور التطبيق
GRANT SELECT, INSERT, UPDATE ON users TO afaq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON roles, role_permissions, user_roles TO afaq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON refresh_tokens TO afaq_app;
GRANT SELECT, INSERT ON audit_logs TO afaq_app;

-- RLS: الطالب يرى صفه فقط؛ الموظف والنظام (مسارات الدخول) يرون الكل.
-- الصلاحيات الدقيقة للموظفين تُفحص في الخادم (RBAC).
-- RLS: a student sees only their own row; staff and system (auth flows) see all.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_access ON users
  USING (app_kind() IN ('staff', 'system') OR id = app_user_id())
  WITH CHECK (app_kind() IN ('staff', 'system') OR id = app_user_id());

ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY refresh_tokens_access ON refresh_tokens
  USING (app_kind() = 'system' OR user_id = app_user_id())
  WITH CHECK (app_kind() = 'system' OR user_id = app_user_id());

ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_roles_access ON user_roles
  USING (app_kind() IN ('staff', 'system') OR user_id = app_user_id())
  WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY roles_read ON roles FOR SELECT USING (true);
CREATE POLICY roles_write ON roles FOR ALL
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_permissions_read ON role_permissions FOR SELECT USING (true);
CREATE POLICY role_permissions_write ON role_permissions FOR ALL
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

-- الطالب لا يقرأ سجل التدقيق؛ الإدراج المباشر من الخدمة يكون باسم الفاعل الحالي
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_read ON audit_logs FOR SELECT USING (app_kind() IN ('staff', 'system'));
CREATE POLICY audit_logs_insert ON audit_logs FOR INSERT WITH CHECK (true);

-- الأدوار المبدئية؛ مدير النظام يملك الكتالوج كاملاً في الكود فلا يحتاج صفوفاً
-- (مطابقة لـ DEFAULT_ROLE_PERMISSIONS في packages/shared)
INSERT INTO roles (key, name_ar, name_en, is_system) VALUES
  ('admin', 'مدير النظام', 'System administrator', true),
  ('counselor', 'مستشار قبول', 'Admissions counselor', false),
  ('editor', 'محرر محتوى', 'Content editor', false),
  ('viewer', 'مشاهد', 'Viewer', false);

INSERT INTO role_permissions (role_id, permission)
SELECT r.id, p.permission FROM roles r
JOIN (VALUES
  ('counselor', 'students.read'), ('counselor', 'students.manage'),
  ('counselor', 'applications.read'), ('counselor', 'applications.manage'),
  ('editor', 'content.manage'), ('editor', 'universities.manage'),
  ('viewer', 'students.read'), ('viewer', 'applications.read')
) AS p (role_key, permission) ON p.role_key = r.key;

-- Down Migration
DROP TABLE IF EXISTS audit_logs, refresh_tokens, user_roles, role_permissions, roles, users;
DROP FUNCTION IF EXISTS audit_row_change();
DROP FUNCTION IF EXISTS audit_logs_immutable();
DROP FUNCTION IF EXISTS app_kind();
DROP FUNCTION IF EXISTS app_user_id();
