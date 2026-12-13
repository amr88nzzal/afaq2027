-- Up Migration
-- المرحلة 5ج: ما بعد القبول — حالات العربون وCAS/CoE والتأشيرة، وتفاصيلها، وتذكير موعد العربون
-- Phase 5c: post-offer statuses (deposit, CAS/CoE, visa), their details, and a deposit-due reminder

ALTER TABLE applications DROP CONSTRAINT applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN ('draft',
  'submitted', 'under_review', 'action_required', 'sent_to_university', 'conditional_offer',
  'unconditional_offer', 'deposit_paid', 'cas_issued', 'visa_in_progress', 'visa_granted',
  'visa_refused', 'enrolled', 'rejected', 'withdrawn'));

ALTER TABLE documents DROP CONSTRAINT documents_category_check;
ALTER TABLE documents ADD CONSTRAINT documents_category_check CHECK (category IN ('passport',
  'photo', 'transcript', 'certificate', 'english_test', 'cv', 'personal_statement',
  'recommendation', 'offer_letter', 'deposit_receipt', 'cas_coe', 'visa', 'other'));

-- تفاصيل ما بعد القبول: صف واحد لكل طلب، يكتبه الموظف ويقرؤه الطالب صاحب الطلب
CREATE TABLE application_post_offer (
  application_id uuid PRIMARY KEY REFERENCES applications (id) ON DELETE CASCADE,
  deposit_amount numeric(10, 2) CHECK (deposit_amount BETWEEN 0 AND 1000000),
  deposit_currency char(3) CHECK (deposit_currency IN ('GBP', 'AUD', 'NZD', 'USD', 'EUR')),
  deposit_due_on date,
  deposit_paid_on date,
  -- رقم CAS (بريطانيا) أو CoE (أستراليا)
  cas_number text CHECK (cas_number ~ '^[A-Za-z0-9-]{1,40}$'),
  cas_issued_on date,
  -- رقم طلب التأشيرة (GWF/TRN...)
  visa_reference text CHECK (visa_reference ~ '^[A-Za-z0-9-]{1,40}$'),
  visa_applied_on date,
  visa_biometrics_on date,
  visa_decision_on date,
  -- متى أُرسل تذكير موعد العربون (يُصفَّر إذا تغيّر الموعد)
  deposit_reminder_at timestamptz,
  updated_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_offer_amount_currency CHECK ((deposit_amount IS NULL) = (deposit_currency IS NULL))
);
CREATE INDEX application_post_offer_due_idx ON application_post_offer (deposit_due_on)
  WHERE deposit_due_on IS NOT NULL AND deposit_paid_on IS NULL AND deposit_reminder_at IS NULL;

CREATE TRIGGER application_post_offer_audit AFTER INSERT OR UPDATE OR DELETE ON application_post_offer
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('updated_at', 'deposit_reminder_at');

GRANT SELECT, INSERT, UPDATE ON application_post_offer TO afaq_app;

-- RLS: الطالب يقرأ تفاصيل طلباته فقط (عبر RLS الطلبات)؛ الكتابة للموظف، ومهمة التذكير (system) تحدّث وقت الإرسال
ALTER TABLE application_post_offer ENABLE ROW LEVEL SECURITY;
CREATE POLICY application_post_offer_read ON application_post_offer FOR SELECT
  USING (app_kind() IN ('staff', 'system') OR application_id IN (SELECT id FROM applications));
CREATE POLICY application_post_offer_insert ON application_post_offer FOR INSERT
  WITH CHECK (app_kind() = 'staff');
CREATE POLICY application_post_offer_update ON application_post_offer FOR UPDATE
  USING (app_kind() IN ('staff', 'system')) WITH CHECK (app_kind() IN ('staff', 'system'));

-- مهمة التذكير (system) تقرأ الطلب لمعرفة الطالب والمستشار والحالة
CREATE POLICY applications_system_read ON applications FOR SELECT
  USING (app_kind() = 'system');

-- Down Migration
DROP POLICY IF EXISTS applications_system_read ON applications;
DROP TABLE IF EXISTS application_post_offer;
UPDATE documents SET category = 'other' WHERE category IN ('deposit_receipt', 'cas_coe');
ALTER TABLE documents DROP CONSTRAINT documents_category_check;
ALTER TABLE documents ADD CONSTRAINT documents_category_check CHECK (category IN ('passport',
  'photo', 'transcript', 'certificate', 'english_test', 'cv', 'personal_statement',
  'recommendation', 'offer_letter', 'visa', 'other'));
ALTER TABLE applications DROP CONSTRAINT applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN ('draft',
  'submitted', 'under_review', 'action_required', 'sent_to_university', 'conditional_offer',
  'unconditional_offer', 'enrolled', 'rejected', 'withdrawn'));
