-- Up Migration
-- المرحلة 5أ: البريد والحسابات (استعادة كلمة المرور، تأكيد البريد، الدعوات، TOTP، تيليجرام، طابور الإشعارات)
-- Phase 5a: email and accounts (password reset, email verification, invites, TOTP, Telegram, notification outbox)

ALTER TABLE users
  ADD COLUMN locale text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  ADD COLUMN email_verified_at timestamptz,
  ADD COLUMN privacy_accepted_at timestamptz,
  ADD COLUMN privacy_version text CHECK (length(privacy_version) <= 20),
  ADD COLUMN invited_at timestamptz,
  -- سر TOTP مشفّر بـ AES-256-GCM (مفاتيح FILES_ENCRYPTION_KEYS)؛ لا يُفعَّل قبل تأكيد رمز صحيح
  ADD COLUMN totp_secret text,
  ADD COLUMN totp_enabled_at timestamptz,
  -- آخر خطوة زمنية قُبلت: يمنع إعادة استعمال الرمز نفسه
  ADD COLUMN totp_last_step bigint;

-- السر وخطوته خارج سجل التدقيق
DROP TRIGGER users_audit ON users;
CREATE TRIGGER users_audit AFTER INSERT OR UPDATE OR DELETE ON users FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('password_hash', 'failed_logins', 'locked_until',
                                    'last_login_at', 'updated_at', 'permissions_version',
                                    'totp_secret', 'totp_last_step');

-- توكنات الحساب لمرة واحدة: تُخزَّن مجزّأة (sha256) ولا يُحفظ الأصل
CREATE TABLE account_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('password_reset', 'email_verify', 'invite')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_tokens_user_idx ON account_tokens (user_id, purpose, created_at DESC);

CREATE TABLE totp_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX totp_recovery_codes_user_idx ON totp_recovery_codes (user_id);

-- ربط تيليجرام: رمز قصير العمر من البوابة/اللوحة يرسله المستخدم للبوت (/start CODE)
CREATE TABLE telegram_links (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  chat_id bigint NOT NULL,
  username text CHECK (length(username) <= 100),
  linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX telegram_links_chat_idx ON telegram_links (chat_id);

CREATE TABLE telegram_link_codes (
  code_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX telegram_link_codes_user_idx ON telegram_link_codes (user_id);

-- طابور الإشعارات (outbox): يُدرج داخل معاملة العمل نفسها، ويرسله العامل مع إعادة المحاولة.
-- العنوان واللغة تُقرأ من المستخدم وقت الإرسال، والروابط الحساسة تُحذف من payload بعد الإرسال.
-- Notification outbox: inserted in the business transaction, delivered by the worker with retries.
CREATE TABLE notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'telegram')),
  template text NOT NULL CHECK (template ~ '^[a-z_]{1,50}$'),
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_outbox_due_idx ON notification_outbox (next_attempt_at)
  WHERE status = 'pending';
CREATE INDEX notification_outbox_user_idx ON notification_outbox (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON account_tokens, totp_recovery_codes,
  telegram_links, telegram_link_codes, notification_outbox TO afaq_app;

-- RLS: التوكنات للنظام (مسارات المصادقة والعامل) وللموظف (إنشاء دعوة) فقط؛ الطالب لا يراها
ALTER TABLE account_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY account_tokens_access ON account_tokens
  USING (app_kind() IN ('system', 'staff'))
  WITH CHECK (app_kind() IN ('system', 'staff'));

ALTER TABLE totp_recovery_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY totp_recovery_codes_access ON totp_recovery_codes
  USING (app_kind() = 'system' OR user_id = app_user_id())
  WITH CHECK (app_kind() = 'system' OR user_id = app_user_id());

ALTER TABLE telegram_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY telegram_links_access ON telegram_links
  USING (app_kind() = 'system' OR user_id = app_user_id())
  WITH CHECK (app_kind() = 'system' OR user_id = app_user_id());

ALTER TABLE telegram_link_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY telegram_link_codes_access ON telegram_link_codes
  USING (app_kind() = 'system' OR user_id = app_user_id())
  WITH CHECK (app_kind() = 'system' OR user_id = app_user_id());

-- أي فاعل مصادَق يُدرج إشعاراً عبر الخدمة (رسالة الطالب تنبّه المستشار)،
-- لكن القراءة والتحديث للعامل (system) فقط فلا يرى أحد إشعارات غيره
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_outbox_insert ON notification_outbox FOR INSERT
  WITH CHECK (app_kind() IN ('system', 'staff', 'student'));
CREATE POLICY notification_outbox_system ON notification_outbox FOR ALL
  USING (app_kind() = 'system') WITH CHECK (app_kind() = 'system');

-- Down Migration
DROP TABLE IF EXISTS notification_outbox, telegram_link_codes, telegram_links,
  totp_recovery_codes, account_tokens;
DROP TRIGGER users_audit ON users;
CREATE TRIGGER users_audit AFTER INSERT OR UPDATE OR DELETE ON users FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('password_hash', 'failed_logins', 'locked_until',
                                    'last_login_at', 'updated_at', 'permissions_version');
ALTER TABLE users
  DROP COLUMN locale, DROP COLUMN email_verified_at, DROP COLUMN privacy_accepted_at,
  DROP COLUMN privacy_version, DROP COLUMN invited_at, DROP COLUMN totp_secret,
  DROP COLUMN totp_enabled_at, DROP COLUMN totp_last_step;
