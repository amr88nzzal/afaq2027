-- Up Migration
-- المرحلة 5ب: الاستفسارات (زوار بلا حساب)، أوقات المستشارين، الاجتماعات، وبريد لغير المستخدمين
-- Phase 5b: inquiries (visitors without an account), counselor availability, meetings, email to non-users

-- منع تداخل اجتماعات المستشار في القاعدة نفسها (قيد EXCLUDE يحتاج btree_gist)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- رقم مرجعي مقروء: INQ-2027-00001
CREATE SEQUENCE inquiry_ref_seq;

CREATE TABLE inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE
    DEFAULT 'INQ-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('inquiry_ref_seq')::text, 5, '0'),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 200),
  email citext NOT NULL CHECK (length(email) <= 254),
  phone text CHECK (length(phone) <= 30),
  residence_country char(2) CHECK (residence_country ~ '^[A-Z]{2}$'),
  destination char(2) CHECK (destination IN ('GB', 'AU', 'NZ')),
  study_level text CHECK (study_level IN ('foundation', 'diploma', 'bachelor', 'master', 'phd')),
  message text CHECK (length(message) <= 2000),
  source text NOT NULL CHECK (source IN ('contact_form', 'booking', 'staff')),
  locale text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  timezone text CHECK (length(timezone) <= 60),
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'converted', 'closed')),
  close_reason text CHECK (close_reason IN ('not_interested', 'unreachable', 'spam', 'other')),
  assigned_to uuid REFERENCES users (id) ON DELETE SET NULL,
  -- بعد التحويل: حساب الطالب (دعوة جديدة أو حساب قائم بالبريد نفسه)
  student_id uuid REFERENCES users (id) ON DELETE SET NULL,
  privacy_accepted_at timestamptz,
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inquiries_closed_reason CHECK ((status = 'closed') = (close_reason IS NOT NULL)),
  CONSTRAINT inquiries_converted_student CHECK (status <> 'converted' OR student_id IS NOT NULL)
);
CREATE INDEX inquiries_status_idx ON inquiries (status, updated_at DESC);
CREATE INDEX inquiries_email_idx ON inquiries (email, created_at DESC);
CREATE INDEX inquiries_assigned_idx ON inquiries (assigned_to) WHERE assigned_to IS NOT NULL;

-- ملاحظات الموظفين الداخلية ورسائل الزائر اللاحقة (author_id فارغ = الزائر)
CREATE TABLE inquiry_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id uuid NOT NULL REFERENCES inquiries (id) ON DELETE CASCADE,
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  author_name text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inquiry_notes_inquiry_idx ON inquiry_notes (inquiry_id, created_at);

-- أوقات المستشار الأسبوعية بمنطقته الزمنية (0 = الأحد كما في extract(dow))
CREATE TABLE counselor_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  timezone text NOT NULL CHECK (length(timezone) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX counselor_availability_idx ON counselor_availability (counselor_id, weekday);

-- إجازات وأوقات محجوبة
CREATE TABLE counselor_time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  note text CHECK (length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX counselor_time_off_idx ON counselor_time_off (counselor_id, ends_at);

CREATE TABLE meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  counselor_id uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  -- لقطة اسم المستشار: الطالب لا يقرأ صفوف الموظفين (RLS)
  counselor_name text NOT NULL,
  -- منطقة المستشار الزمنية وقت الحجز: لعرض الوقت في بريده دون قراءة جداول الموظفين
  counselor_timezone text CHECK (length(counselor_timezone) <= 60),
  student_id uuid REFERENCES users (id) ON DELETE CASCADE,
  inquiry_id uuid REFERENCES inquiries (id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  meeting_url text CHECK (meeting_url ~ '^https://' AND length(meeting_url) <= 500),
  topic text CHECK (length(topic) <= 200),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
  cancel_reason text CHECK (length(cancel_reason) <= 500),
  booked_by text NOT NULL CHECK (booked_by IN ('visitor', 'student', 'staff')),
  attendee_timezone text CHECK (length(attendee_timezone) <= 60),
  -- رقم التعديل لملف ics (SEQUENCE): كل تعديل أو إلغاء يرفعه
  sequence integer NOT NULL DEFAULT 0,
  reminder_day_at timestamptz,
  reminder_hour_at timestamptz,
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '4 hours'),
  CONSTRAINT meetings_attendee CHECK (student_id IS NOT NULL OR inquiry_id IS NOT NULL),
  -- لا اجتماعان مجدولان متداخلان للمستشار نفسه، حتى مع الحجز المتزامن
  CONSTRAINT meetings_no_overlap EXCLUDE USING gist
    (counselor_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'scheduled')
);
CREATE INDEX meetings_starts_idx ON meetings (starts_at) WHERE status = 'scheduled';
CREATE INDEX meetings_student_idx ON meetings (student_id, starts_at DESC) WHERE student_id IS NOT NULL;
CREATE INDEX meetings_inquiry_idx ON meetings (inquiry_id) WHERE inquiry_id IS NOT NULL;
CREATE INDEX meetings_counselor_idx ON meetings (counselor_id, starts_at);

-- الطالب لا يغيّر من اجتماعه إلا الإلغاء (مع سببه) قبل بدايته
CREATE FUNCTION meetings_student_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_kind() <> 'student' THEN
    RETURN NEW;
  END IF;
  IF (NEW.counselor_id, NEW.counselor_name, NEW.counselor_timezone, NEW.student_id, NEW.inquiry_id, NEW.starts_at,
      NEW.ends_at, NEW.meeting_url, NEW.topic, NEW.booked_by, NEW.created_by)
     IS DISTINCT FROM
     (OLD.counselor_id, OLD.counselor_name, OLD.counselor_timezone, OLD.student_id, OLD.inquiry_id, OLD.starts_at,
      OLD.ends_at, OLD.meeting_url, OLD.topic, OLD.booked_by, OLD.created_by)
     OR NOT (OLD.status = 'scheduled' AND NEW.status = 'cancelled' AND OLD.starts_at > now()) THEN
    RAISE EXCEPTION 'student may only cancel an upcoming meeting' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER meetings_student BEFORE UPDATE ON meetings
  FOR EACH ROW EXECUTE FUNCTION meetings_student_guard();

-- الأوقات المتاحة للحجز: تُحسب من أوقات المستشارين النشطين ناقص اجتماعاتهم وإجازاتهم.
-- SECURITY DEFINER لأن الزائر والطالب لا يقرآن الجداول نفسها؛ تعيد الوقت واسم المستشار ومنطقته فقط
-- (المسار العام يحذف الاسم ولا يعرض إلا الأوقات).
-- Free booking slots; DST-safe because each local time is converted with AT TIME ZONE.
CREATE FUNCTION meeting_free_slots(p_from timestamptz, p_to timestamptz, p_minutes integer)
RETURNS TABLE (counselor_id uuid, counselor_name text, counselor_timezone text, starts_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.counselor_id, u.full_name, a.timezone, s.starts_at
    FROM counselor_availability a
    JOIN users u ON u.id = a.counselor_id AND u.kind = 'staff' AND u.status = 'active'
   CROSS JOIN LATERAL generate_series(
           (p_from AT TIME ZONE a.timezone)::date - 1,
           (p_to AT TIME ZONE a.timezone)::date,
           interval '1 day') AS d(day)
   CROSS JOIN LATERAL generate_series(
           (d.day::date + a.start_time) AT TIME ZONE a.timezone,
           ((d.day::date + a.end_time) AT TIME ZONE a.timezone) - make_interval(mins => p_minutes),
           make_interval(mins => p_minutes)) AS s(starts_at)
   WHERE p_minutes BETWEEN 5 AND 240
     AND p_to - p_from <= interval '32 days'
     AND extract(dow FROM d.day) = a.weekday
     AND s.starts_at >= p_from AND s.starts_at < p_to
     AND NOT EXISTS (
           SELECT 1 FROM meetings m
            WHERE m.counselor_id = a.counselor_id AND m.status = 'scheduled'
              AND tstzrange(m.starts_at, m.ends_at)
                  && tstzrange(s.starts_at, s.starts_at + make_interval(mins => p_minutes)))
     AND NOT EXISTS (
           SELECT 1 FROM counselor_time_off t
            WHERE t.counselor_id = a.counselor_id
              AND tstzrange(t.starts_at, t.ends_at)
                  && tstzrange(s.starts_at, s.starts_at + make_interval(mins => p_minutes)))
$$;
REVOKE ALL ON FUNCTION meeting_free_slots(timestamptz, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION meeting_free_slots(timestamptz, timestamptz, integer) TO afaq_app;

-- طابور الإشعارات يرسل أيضاً لزائر بلا حساب (بريد فقط): العنوان واللغة يُحفظان في الصف
ALTER TABLE notification_outbox
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN to_email citext CHECK (length(to_email) <= 254),
  ADD COLUMN to_locale text CHECK (to_locale IN ('ar', 'en')),
  ADD CONSTRAINT notification_outbox_recipient
    CHECK (user_id IS NOT NULL OR (to_email IS NOT NULL AND channel = 'email'));

-- التدقيق التلقائي (الرسالة نص كبير من الزائر)
CREATE TRIGGER inquiries_audit AFTER INSERT OR UPDATE OR DELETE ON inquiries
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at', 'message');
CREATE TRIGGER meetings_audit AFTER INSERT OR UPDATE OR DELETE ON meetings
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at', 'reminder_day_at', 'reminder_hour_at');
CREATE TRIGGER counselor_availability_audit AFTER INSERT OR DELETE ON counselor_availability
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
CREATE TRIGGER counselor_time_off_audit AFTER INSERT OR DELETE ON counselor_time_off
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();

GRANT SELECT, INSERT, UPDATE ON inquiries TO afaq_app;
GRANT USAGE ON SEQUENCE inquiry_ref_seq TO afaq_app;
GRANT SELECT, INSERT ON inquiry_notes TO afaq_app;
GRANT SELECT, INSERT, DELETE ON counselor_availability, counselor_time_off TO afaq_app;
GRANT SELECT, INSERT, UPDATE ON meetings TO afaq_app;

-- RLS: الاستفسارات والأوقات للموظفين، والنموذج العام يكتب بفاعل system بعد التحقق.
-- الطالب يرى اجتماعاته فقط، ويحجز لنفسه، ويلغي (الحارس أعلاه).
ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY inquiries_access ON inquiries
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE inquiry_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY inquiry_notes_access ON inquiry_notes
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE counselor_availability ENABLE ROW LEVEL SECURITY;
CREATE POLICY counselor_availability_access ON counselor_availability
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE counselor_time_off ENABLE ROW LEVEL SECURITY;
CREATE POLICY counselor_time_off_access ON counselor_time_off
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY meetings_read ON meetings FOR SELECT
  USING (app_kind() IN ('staff', 'system') OR student_id = app_user_id());
CREATE POLICY meetings_insert ON meetings FOR INSERT
  WITH CHECK (app_kind() IN ('staff', 'system')
              OR (student_id = app_user_id() AND booked_by = 'student'
                  AND status = 'scheduled' AND inquiry_id IS NULL AND meeting_url IS NULL));
CREATE POLICY meetings_update ON meetings FOR UPDATE
  USING (app_kind() IN ('staff', 'system') OR student_id = app_user_id())
  WITH CHECK (app_kind() IN ('staff', 'system') OR student_id = app_user_id());

-- الصلاحيات الجديدة للأدوار المبدئية (مطابقة لـ DEFAULT_ROLE_PERMISSIONS)
INSERT INTO role_permissions (role_id, permission)
SELECT r.id, p.permission FROM roles r
JOIN (VALUES
  ('counselor', 'inquiries.read'), ('counselor', 'inquiries.manage'),
  ('counselor', 'meetings.manage'), ('viewer', 'inquiries.read')
) AS p (role_key, permission) ON p.role_key = r.key
ON CONFLICT DO NOTHING;

-- Down Migration
DELETE FROM role_permissions
 WHERE permission IN ('inquiries.read', 'inquiries.manage', 'meetings.manage');
DELETE FROM notification_outbox WHERE user_id IS NULL;
ALTER TABLE notification_outbox
  DROP CONSTRAINT notification_outbox_recipient,
  DROP COLUMN to_email,
  DROP COLUMN to_locale,
  ALTER COLUMN user_id SET NOT NULL;
DROP FUNCTION IF EXISTS meeting_free_slots(timestamptz, timestamptz, integer);
DROP TABLE IF EXISTS meetings, counselor_time_off, counselor_availability, inquiry_notes, inquiries;
DROP FUNCTION IF EXISTS meetings_student_guard();
DROP SEQUENCE IF EXISTS inquiry_ref_seq;
