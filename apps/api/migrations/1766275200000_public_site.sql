-- Up Migration
-- Phase 7: صورة غلاف حقيقية لكل جامعة (من مكتبة الوسائط) تُعرض في الموقع العام
ALTER TABLE universities
  ADD COLUMN cover_media_id uuid CONSTRAINT universities_cover_media_fk
    REFERENCES media (id) ON DELETE RESTRICT;

-- Down Migration
ALTER TABLE universities DROP COLUMN IF EXISTS cover_media_id;
