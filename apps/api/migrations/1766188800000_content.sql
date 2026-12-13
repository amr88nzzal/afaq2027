-- Up Migration
-- المرحلة 6: المحتوى (صفحات ومقالات وفقرات بلغتين)، مكتبة الوسائط العامة، إعدادات الموقع
-- Phase 6: bilingual pages/articles/blocks, public media library, site settings

-- ───────────── الوسائط ─────────────
-- الصورة يعيد الخادم ترميزها WebP قبل الحفظ؛ البايتات في جدول منفصل كي تبقى القوائم خفيفة،
-- وتدخل في النسخة الاحتياطية اليومية للقاعدة مع بقية البيانات.
CREATE TABLE media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  mime_type text NOT NULL CHECK (mime_type IN ('image/webp')),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 4000),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 4000),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  sha256 char(64) NOT NULL,
  alt_ar text CHECK (length(alt_ar) <= 300),
  alt_en text CHECK (length(alt_en) <= 300),
  uploaded_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_created_idx ON media (created_at DESC);

CREATE TABLE media_blobs (
  media_id uuid PRIMARY KEY REFERENCES media (id) ON DELETE CASCADE,
  data bytea NOT NULL
);

-- شعار الجامعة؛ لا تُحذف صورة مستعملة
ALTER TABLE universities
  ADD COLUMN logo_media_id uuid CONSTRAINT universities_logo_media_fk
    REFERENCES media (id) ON DELETE RESTRICT;

-- ───────────── الصفحات والمقالات ─────────────
CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('page', 'article')),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 120),
  title_ar text NOT NULL CHECK (length(title_ar) BETWEEN 1 AND 200),
  title_en text NOT NULL CHECK (length(title_en) BETWEEN 1 AND 200),
  summary_ar text CHECK (length(summary_ar) <= 300),
  summary_en text CHECK (length(summary_en) <= 300),
  -- Markdown؛ الواجهة تعرضه بلا HTML خام
  body_ar text CHECK (length(body_ar) <= 100000),
  body_en text CHECK (length(body_en) <= 100000),
  cover_media_id uuid CONSTRAINT posts_cover_media_fk REFERENCES media (id) ON DELETE RESTRICT,
  is_published boolean NOT NULL DEFAULT false,
  -- يُختم عند أول نشر؛ قيمة مستقبلية = نشر مجدول
  published_at timestamptz,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, slug),
  CONSTRAINT posts_published_at CHECK (NOT is_published OR published_at IS NOT NULL)
);
CREATE INDEX posts_public_idx ON posts (kind, published_at DESC) WHERE is_published;

-- ───────────── الفقرات ─────────────
CREATE TABLE content_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,3}$' AND length(key) <= 80),
  title_ar text CHECK (length(title_ar) <= 200),
  title_en text CHECK (length(title_en) <= 200),
  body_ar text CHECK (length(body_ar) <= 20000),
  body_en text CHECK (length(body_en) <= 20000),
  media_id uuid CONSTRAINT content_blocks_media_fk REFERENCES media (id) ON DELETE RESTRICT,
  link_url text CHECK (length(link_url) <= 500 AND (link_url ~ '^/[^/]' OR link_url = '/' OR link_url ~* '^https://')),
  link_label_ar text CHECK (length(link_label_ar) <= 100),
  link_label_en text CHECK (length(link_label_en) <= 100),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────── الإعدادات ─────────────
-- صف لكل مجموعة؛ شكل القيمة يفحصه الخادم بمخطط Zod (SETTINGS_SCHEMAS)
CREATE TABLE site_settings (
  key text PRIMARY KEY CHECK (key IN ('contact', 'social', 'seo')),
  value jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(value) = 'object'),
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_settings (key) VALUES ('contact'), ('social'), ('seo');

-- الفقرات التي يستعملها الموقع العام (المرحلة 7)؛ تبدأ معطّلة حتى تُكتب
INSERT INTO content_blocks (key, sort_order, is_active) VALUES
  ('home.hero', 1, false),
  ('home.services', 2, false),
  ('home.why_us', 3, false),
  ('home.steps', 4, false),
  ('home.cta', 5, false),
  ('footer.about', 10, false);

-- التدقيق التلقائي (بلا بايتات الصور)
CREATE TRIGGER media_audit AFTER INSERT OR UPDATE OR DELETE ON media FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER posts_audit AFTER INSERT OR UPDATE OR DELETE ON posts FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER content_blocks_audit AFTER INSERT OR UPDATE OR DELETE ON content_blocks
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER site_settings_audit AFTER UPDATE ON site_settings FOR EACH ROW
  EXECUTE FUNCTION audit_row_change('updated_at');

GRANT SELECT, INSERT, UPDATE, DELETE ON media, media_blobs, posts, content_blocks TO afaq_app;
-- الإعدادات ثابتة المفاتيح: تعديل فقط
GRANT SELECT, UPDATE ON site_settings TO afaq_app;

-- RLS: الوسائط والإعدادات والفقرات المفعّلة عامة للقراءة؛ المحتوى يظهر للزائر بعد وقت نشره
-- فقط؛ الكتابة للموظف فقط (والصلاحية الدقيقة في الخادم).
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_read ON media FOR SELECT USING (true);
CREATE POLICY media_write ON media FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE media_blobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY media_blobs_read ON media_blobs FOR SELECT USING (true);
CREATE POLICY media_blobs_write ON media_blobs FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY posts_read ON posts FOR SELECT
  USING (app_kind() IN ('staff', 'system') OR (is_published AND published_at <= now()));
CREATE POLICY posts_write ON posts FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE content_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY content_blocks_read ON content_blocks FOR SELECT
  USING (is_active OR app_kind() IN ('staff', 'system'));
CREATE POLICY content_blocks_write ON content_blocks FOR ALL
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_settings_read ON site_settings FOR SELECT USING (true);
CREATE POLICY site_settings_write ON site_settings FOR UPDATE
  USING (app_kind() = 'staff') WITH CHECK (app_kind() = 'staff');

-- Down Migration
DROP TABLE IF EXISTS site_settings, content_blocks, posts;
ALTER TABLE universities DROP COLUMN IF EXISTS logo_media_id;
DROP TABLE IF EXISTS media_blobs, media;
