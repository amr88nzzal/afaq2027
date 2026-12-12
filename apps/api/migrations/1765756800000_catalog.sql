-- Up Migration
-- المرحلة 3: الدول والجامعات والتخصصات
-- Phase 3: countries, universities and programs

CREATE TABLE countries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- رمز ISO 3166-1 ثابت بعد الإنشاء؛ مرجع الجامعات وفلتر الروابط (?country=GB)
  code char(2) NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{2}$'),
  name_ar text NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 200),
  name_en text NOT NULL CHECK (length(name_en) BETWEEN 1 AND 200),
  currency char(3) NOT NULL CHECK (currency IN ('GBP', 'AUD', 'NZD', 'USD', 'EUR')),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code char(2) NOT NULL REFERENCES countries (code) ON UPDATE RESTRICT ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
  name_ar text NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 200),
  name_en text NOT NULL CHECK (length(name_en) BETWEEN 1 AND 200),
  city_ar text CHECK (length(city_ar) <= 100),
  city_en text CHECK (length(city_en) <= 100),
  website text CHECK (website ~* '^https?://' AND length(website) <= 500),
  description_ar text CHECK (length(description_ar) <= 5000),
  description_en text CHECK (length(description_en) <= 5000),
  world_ranking integer CHECK (world_ranking BETWEEN 1 AND 5000),
  is_published boolean NOT NULL DEFAULT false,
  is_featured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX universities_country_idx ON universities (country_code, is_published);

CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- الحذف مقيّد: لا تُحذف جامعة لها تخصصات (وفي المرحلة 4 لا يُحذف تخصص له طلبات)
  university_id uuid NOT NULL REFERENCES universities (id) ON DELETE RESTRICT,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
  name_ar text NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 200),
  name_en text NOT NULL CHECK (length(name_en) BETWEEN 1 AND 200),
  level text NOT NULL CHECK (level IN ('foundation', 'diploma', 'bachelor', 'master', 'phd')),
  field text NOT NULL CHECK (field IN ('business', 'engineering', 'computing', 'medicine',
    'health', 'law', 'science', 'social_sciences', 'arts', 'education', 'architecture',
    'hospitality', 'other')),
  study_mode text NOT NULL DEFAULT 'full_time'
    CHECK (study_mode IN ('full_time', 'part_time', 'online')),
  duration_months smallint CHECK (duration_months BETWEEN 1 AND 120),
  -- أشهر البدء 1..12
  intakes smallint[] NOT NULL DEFAULT '{}'
    CHECK (intakes <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]),
  -- الرسوم السنوية بالوحدة الكبرى للعملة (جنيه، دولار...)
  tuition_fee integer CHECK (tuition_fee BETWEEN 0 AND 1000000),
  currency char(3) CHECK (currency IN ('GBP', 'AUD', 'NZD', 'USD', 'EUR')),
  ielts_overall numeric(2, 1) CHECK (ielts_overall BETWEEN 4 AND 9),
  description_ar text CHECK (length(description_ar) <= 5000),
  description_en text CHECK (length(description_en) <= 5000),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (university_id, slug),
  CONSTRAINT programs_fee_currency CHECK (tuition_fee IS NULL OR currency IS NOT NULL)
);
CREATE INDEX programs_search_idx ON programs (level, field) WHERE is_published;

-- التدقيق التلقائي (نفس دالة المرحلة 2)
CREATE TRIGGER countries_audit AFTER INSERT OR UPDATE OR DELETE ON countries FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER universities_audit AFTER INSERT OR UPDATE OR DELETE ON universities FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER programs_audit AFTER INSERT OR UPDATE OR DELETE ON programs FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');

-- الدول لا تُحذف (تُعطَّل)؛ الجامعات والتخصصات تُحذف بقيود المفاتيح
GRANT SELECT, INSERT, UPDATE ON countries TO afaq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON universities, programs TO afaq_app;

-- RLS: الزائر والطالب يرون المنشور فقط داخل دولة مفعّلة وجامعة منشورة؛
-- الموظف يرى الكل، والكتابة للموظف فقط (والصلاحية الدقيقة في الخادم).
-- RLS: visitors and students see only published rows under an active country and a
-- published university; staff see everything; only staff write (fine RBAC in the API).
ALTER TABLE countries ENABLE ROW LEVEL SECURITY;
CREATE POLICY countries_read ON countries FOR SELECT
  USING (is_active OR app_kind() IN ('staff', 'system'));
CREATE POLICY countries_write ON countries FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE universities ENABLE ROW LEVEL SECURITY;
CREATE POLICY universities_read ON universities FOR SELECT
  USING (app_kind() IN ('staff', 'system')
         OR (is_published AND country_code IN (SELECT code FROM countries)));
CREATE POLICY universities_write ON universities FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE programs ENABLE ROW LEVEL SECURITY;
CREATE POLICY programs_read ON programs FOR SELECT
  USING (app_kind() IN ('staff', 'system')
         OR (is_published AND university_id IN (SELECT id FROM universities)));
CREATE POLICY programs_write ON programs FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

-- الدول المبدئية للوكالة
INSERT INTO countries (code, name_ar, name_en, currency, sort_order) VALUES
  ('GB', 'المملكة المتحدة', 'United Kingdom', 'GBP', 1),
  ('AU', 'أستراليا', 'Australia', 'AUD', 2),
  ('NZ', 'نيوزيلندا', 'New Zealand', 'NZD', 3);

-- صلاحية العرض الجديدة universities.read (مطابقة لـ DEFAULT_ROLE_PERMISSIONS)
INSERT INTO role_permissions (role_id, permission)
SELECT r.id, 'universities.read' FROM roles r
WHERE r.key IN ('counselor', 'editor', 'viewer') AND NOT r.is_system
ON CONFLICT DO NOTHING;

-- Down Migration
DELETE FROM role_permissions WHERE permission = 'universities.read';
DROP TABLE IF EXISTS programs, universities, countries;
