-- Up Migration
-- أول ترحيل: الإضافات الأساسية فقط؛ الجداول تبدأ في المرحلة 2 (المصادقة)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- Down Migration
DROP EXTENSION IF EXISTS citext;
DROP EXTENSION IF EXISTS pgcrypto;
