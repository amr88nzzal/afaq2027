-- Up Migration
-- أدوات التحويل: أدنى معدل للتخصص (لاقتراح التخصصات)، وإيقاف المتابعة التلقائية للطالب،
-- وسجل رسائل المتابعة (لا تتكرر الخطوة)، ومجموعة إعدادات conversion
-- Conversion tools: program minimum grade, follow-up opt-out, follow-up log, settings group

ALTER TABLE programs
  -- النسبة المئوية التقريبية لآخر شهادة؛ فارغة = «يؤكدها المستشار»
  ADD COLUMN min_grade_percent smallint CHECK (min_grade_percent BETWEEN 40 AND 100);

ALTER TABLE users
  -- أوقف الطالب رسائل المتابعة (من حسابه أو رابط إلغاء الاشتراك في البريد)
  ADD COLUMN follow_ups_opt_out_at timestamptz;

CREATE TABLE follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('no_application', 'draft_application')),
  -- الطلب المسودة لنوع draft_application، وفارغ لغيره
  ref_id uuid,
  step smallint NOT NULL CHECK (step BETWEEN 1 AND 5),
  sent_at timestamptz NOT NULL DEFAULT now(),
  -- كل خطوة مرة واحدة فقط مهما تكرر الفحص
  CONSTRAINT follow_ups_once UNIQUE NULLS NOT DISTINCT (user_id, kind, ref_id, step)
);
CREATE INDEX follow_ups_recent_idx ON follow_ups (user_id, sent_at DESC);

GRANT SELECT, INSERT ON follow_ups TO afaq_app;

-- مهمة المتابعة (system) وحدها تكتب، والموظف يقرأ (للتقارير لاحقاً)؛ الطالب لا يرى السجل
ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;
CREATE POLICY follow_ups_read ON follow_ups FOR SELECT
  USING (app_kind() IN ('staff', 'system'));
CREATE POLICY follow_ups_insert ON follow_ups FOR INSERT
  WITH CHECK (app_kind() = 'system');

ALTER TABLE site_settings DROP CONSTRAINT site_settings_key_check;
ALTER TABLE site_settings
  ADD CONSTRAINT site_settings_key_check
  CHECK (key IN ('contact', 'social', 'seo', 'analytics', 'conversion'));
INSERT INTO site_settings (key) VALUES ('conversion') ON CONFLICT DO NOTHING;

-- Down Migration
DELETE FROM site_settings WHERE key = 'conversion';
ALTER TABLE site_settings DROP CONSTRAINT site_settings_key_check;
ALTER TABLE site_settings
  ADD CONSTRAINT site_settings_key_check CHECK (key IN ('contact', 'social', 'seo', 'analytics'));
DROP TABLE IF EXISTS follow_ups;
ALTER TABLE users DROP COLUMN IF EXISTS follow_ups_opt_out_at;
ALTER TABLE programs DROP COLUMN IF EXISTS min_grade_percent;
