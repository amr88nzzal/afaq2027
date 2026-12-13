-- Up Migration
-- المرحلة 4: ملفات الطلاب، طلبات القبول وسجلها، الرسائل، المستندات
-- Phase 4: student profiles, applications and their history, messages, documents

CREATE TABLE student_profiles (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  date_of_birth date CHECK (date_of_birth >= '1940-01-01'),
  gender text CHECK (gender IN ('male', 'female')),
  nationality char(2) CHECK (nationality ~ '^[A-Z]{2}$'),
  residence_country char(2) CHECK (residence_country ~ '^[A-Z]{2}$'),
  city text CHECK (length(city) <= 100),
  education_level text CHECK (education_level IN ('high_school', 'diploma', 'bachelor', 'master', 'other')),
  institution text CHECK (length(institution) <= 200),
  gpa text CHECK (length(gpa) <= 20),
  graduation_year smallint CHECK (graduation_year BETWEEN 1960 AND 2100),
  english_test text CHECK (english_test IN ('ielts', 'toefl', 'pte', 'duolingo', 'none')),
  english_score numeric(4, 1) CHECK (english_score BETWEEN 0 AND 200),
  preferred_level text CHECK (preferred_level IN ('foundation', 'diploma', 'bachelor', 'master', 'phd')),
  about text CHECK (length(about) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- الملف لطالب فقط (لا لموظف)
CREATE FUNCTION student_profiles_kind_guard() RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND kind = 'student') THEN
    RAISE EXCEPTION 'profile owner must be a student' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_profiles_kind BEFORE INSERT OR UPDATE OF user_id ON student_profiles
  FOR EACH ROW EXECUTE FUNCTION student_profiles_kind_guard();

-- رقم مرجعي مقروء: AFQ-2027-00001
CREATE SEQUENCE application_ref_seq;

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE
    DEFAULT 'AFQ-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('application_ref_seq')::text, 5, '0'),
  student_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- لا يُحذف تخصص له طلبات؛ ولقطة الأسماء تحفظ ما قدّم عليه الطالب ولو تغيّر التخصص لاحقاً
  program_id uuid REFERENCES programs (id) ON DELETE RESTRICT,
  program_name_ar text NOT NULL,
  program_name_en text NOT NULL,
  program_level text NOT NULL,
  university_name_ar text NOT NULL,
  university_name_en text NOT NULL,
  country_code char(2) NOT NULL,
  intake_year smallint NOT NULL CHECK (intake_year BETWEEN 2000 AND 2100),
  intake_month smallint NOT NULL CHECK (intake_month BETWEEN 1 AND 12),
  statement text CHECK (length(statement) <= 5000),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'under_review',
    'action_required', 'sent_to_university', 'conditional_offer', 'unconditional_offer',
    'enrolled', 'rejected', 'withdrawn')),
  counselor_id uuid REFERENCES users (id) ON DELETE SET NULL,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX applications_student_idx ON applications (student_id, created_at DESC);
CREATE INDEX applications_status_idx ON applications (status, updated_at DESC);
CREATE INDEX applications_counselor_idx ON applications (counselor_id) WHERE counselor_id IS NOT NULL;
-- لا طلبان مفتوحان للتخصص والموعد نفسيهما
CREATE UNIQUE INDEX applications_no_duplicate ON applications (student_id, program_id, intake_year, intake_month)
  WHERE status NOT IN ('rejected', 'withdrawn');

-- حماية في القاعدة نفسها: الطالب لا يغيّر إلا مسودته، ولا ينقل الحالة إلا تقديماً أو سحباً،
-- ولا يلمس المستشار أو المرجع أو المالك. (الانتقالات الكاملة للموظف في الخادم)
-- DB-level guard: a student may only edit drafts, submit or withdraw.
CREATE FUNCTION applications_student_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_kind() <> 'student' THEN
    RETURN NEW;
  END IF;
  IF NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.counselor_id IS DISTINCT FROM OLD.counselor_id
     OR NEW.program_id IS DISTINCT FROM OLD.program_id
     OR (NEW.program_name_ar, NEW.program_name_en, NEW.program_level, NEW.university_name_ar,
         NEW.university_name_en, NEW.country_code)
        IS DISTINCT FROM (OLD.program_name_ar, OLD.program_name_en, OLD.program_level,
                          OLD.university_name_ar, OLD.university_name_en, OLD.country_code) THEN
    RAISE EXCEPTION 'student cannot change this field' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT ((OLD.status IN ('draft', 'action_required') AND NEW.status = 'submitted')
            OR (OLD.status NOT IN ('draft', 'enrolled', 'rejected', 'withdrawn') AND NEW.status = 'withdrawn')) THEN
      RAISE EXCEPTION 'student cannot move % to %', OLD.status, NEW.status USING ERRCODE = '42501';
    END IF;
  ELSIF OLD.status <> 'draft'
        AND (NEW.intake_year, NEW.intake_month, NEW.statement, NEW.submitted_at)
            IS DISTINCT FROM (OLD.intake_year, OLD.intake_month, OLD.statement, OLD.submitted_at) THEN
    -- خارج المسودة لا يتغير إلا updated_at (رسالة جديدة ترفع الطلب في قائمة الموظفين)
    RAISE EXCEPTION 'only drafts are editable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER applications_student BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION applications_student_guard();

-- سجل الحالات: إضافة فقط (يظهر للطالب)
CREATE TABLE application_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users (id) ON DELETE SET NULL,
  actor_kind text NOT NULL CHECK (actor_kind IN ('staff', 'student', 'system')),
  -- لقطة الاسم: الطالب لا يقرأ صفوف الموظفين في users (RLS)
  actor_name text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  note text CHECK (length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX application_events_app_idx ON application_events (application_id, id);

-- الرسائل بين الطالب والموظفين، والملاحظات الداخلية (internal) للموظفين فقط
CREATE TABLE application_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  author_kind text NOT NULL CHECK (author_kind IN ('staff', 'student')),
  author_name text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT application_messages_internal_staff CHECK (NOT is_internal OR author_kind = 'staff')
);
CREATE INDEX application_messages_app_idx ON application_messages (application_id, created_at);

-- المستندات: ملك الطالب، واختيارياً مرتبطة بطلب. البايتات مشفّرة على القرص خارج القاعدة.
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  application_id uuid REFERENCES applications (id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('passport', 'photo', 'transcript', 'certificate',
    'english_test', 'cv', 'personal_statement', 'recommendation', 'offer_letter', 'visa', 'other')),
  original_name text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 200),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  sha256 char(64) NOT NULL,
  storage_key text NOT NULL UNIQUE,
  key_id text NOT NULL,
  uploaded_by uuid REFERENCES users (id) ON DELETE SET NULL,
  uploaded_by_kind text NOT NULL CHECK (uploaded_by_kind IN ('staff', 'student')),
  uploaded_by_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_student_idx ON documents (student_id, created_at DESC);
CREATE INDEX documents_application_idx ON documents (application_id) WHERE application_id IS NOT NULL;

-- التدقيق التلقائي (statement والجسم والمفاتيح تُستثنى لأنها نصوص كبيرة أو داخلية)
CREATE TRIGGER student_profiles_audit AFTER INSERT OR UPDATE OR DELETE ON student_profiles
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at');
CREATE TRIGGER applications_audit AFTER INSERT OR UPDATE OR DELETE ON applications
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at', 'statement');
CREATE TRIGGER documents_audit AFTER INSERT OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('storage_key', 'key_id', 'sha256');

-- السجل والرسائل إضافة فقط لدور التطبيق
GRANT SELECT, INSERT, UPDATE ON student_profiles TO afaq_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON applications TO afaq_app;
GRANT USAGE ON SEQUENCE application_ref_seq TO afaq_app;
GRANT SELECT, INSERT ON application_events, application_messages TO afaq_app;
GRANT SELECT, INSERT, DELETE ON documents TO afaq_app;

-- RLS: الطالب يرى ويكتب ما يخصّه فقط؛ الموظف يرى الكل (والصلاحية الدقيقة في الخادم)
-- RLS: a student sees and writes only their own rows; staff see all (fine RBAC in the API)
ALTER TABLE student_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY student_profiles_access ON student_profiles
  USING (app_kind() = 'staff' OR user_id = app_user_id())
  WITH CHECK (app_kind() = 'staff' OR user_id = app_user_id());

ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY applications_read ON applications FOR SELECT
  USING (app_kind() = 'staff' OR student_id = app_user_id());
CREATE POLICY applications_insert ON applications FOR INSERT
  WITH CHECK (app_kind() = 'staff'
              OR (student_id = app_user_id() AND status = 'draft' AND counselor_id IS NULL));
CREATE POLICY applications_update ON applications FOR UPDATE
  USING (app_kind() = 'staff' OR student_id = app_user_id())
  WITH CHECK (app_kind() = 'staff' OR student_id = app_user_id());
-- الطالب يحذف مسودته فقط؛ الموظف لا يحذف الطلبات (تُرفض أو تُسحب)
CREATE POLICY applications_delete ON applications FOR DELETE
  USING (student_id = app_user_id() AND status = 'draft');

ALTER TABLE application_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY application_events_read ON application_events FOR SELECT
  USING (app_kind() = 'staff' OR application_id IN (SELECT id FROM applications));
CREATE POLICY application_events_insert ON application_events FOR INSERT
  WITH CHECK ((app_kind() = 'staff' AND actor_kind = 'staff')
              OR (actor_kind = 'student' AND actor_id = app_user_id()
                  AND application_id IN (SELECT id FROM applications)));

ALTER TABLE application_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY application_messages_read ON application_messages FOR SELECT
  USING (app_kind() = 'staff'
         OR (NOT is_internal AND application_id IN (SELECT id FROM applications)));
CREATE POLICY application_messages_insert ON application_messages FOR INSERT
  WITH CHECK ((app_kind() = 'staff' AND author_kind = 'staff' AND author_id = app_user_id())
              OR (author_kind = 'student' AND author_id = app_user_id() AND NOT is_internal
                  AND application_id IN (SELECT id FROM applications)));

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY documents_read ON documents FOR SELECT
  USING (app_kind() = 'staff' OR student_id = app_user_id());
CREATE POLICY documents_insert ON documents FOR INSERT
  WITH CHECK ((app_kind() = 'staff' AND uploaded_by_kind = 'staff')
              OR (student_id = app_user_id() AND uploaded_by = app_user_id()
                  AND uploaded_by_kind = 'student'));
-- الطالب يحذف ما رفعه بنفسه فقط (لا خطاب القبول الذي رفعه الموظف)
CREATE POLICY documents_delete ON documents FOR DELETE
  USING (app_kind() = 'staff' OR (student_id = app_user_id() AND uploaded_by = app_user_id()));

-- Down Migration
DROP TABLE IF EXISTS documents, application_messages, application_events, applications, student_profiles;
DROP SEQUENCE IF EXISTS application_ref_seq;
DROP FUNCTION IF EXISTS applications_student_guard();
DROP FUNCTION IF EXISTS student_profiles_kind_guard();
