-- Up Migration
-- قياس الزيارات (Umami ذاتي الاستضافة): مجموعة إعدادات جديدة فيها مفتاح التفعيل ومعرّف الموقع في Umami
-- Visitor analytics (self-hosted Umami): new settings group holding the on/off switch and Umami website id

ALTER TABLE site_settings DROP CONSTRAINT site_settings_key_check;
ALTER TABLE site_settings
  ADD CONSTRAINT site_settings_key_check CHECK (key IN ('contact', 'social', 'seo', 'analytics'));
INSERT INTO site_settings (key) VALUES ('analytics') ON CONFLICT DO NOTHING;

-- Down Migration
DELETE FROM site_settings WHERE key = 'analytics';
ALTER TABLE site_settings DROP CONSTRAINT site_settings_key_check;
ALTER TABLE site_settings
  ADD CONSTRAINT site_settings_key_check CHECK (key IN ('contact', 'social', 'seo'));
