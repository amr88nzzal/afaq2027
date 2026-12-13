-- Up Migration
-- المرحلة 9: حق الطالب في بياناته — طلب الحذف ومسح البيانات الشخصية (مع إبقاء أرقام الطلبات للتقارير)
-- Phase 9: student data rights — erasure request and personal-data erasure (application counts kept)

ALTER TABLE users
  -- طلب الطالب حذف بياناته (من البوابة)؛ ينفّذه موظف بصلاحية students.erase
  ADD COLUMN erasure_requested_at timestamptz,
  -- متى مُسحت البيانات الشخصية؛ الصف يبقى «شاهداً» مجهول الهوية لتبقى الطلبات في التقارير
  ADD COLUMN erased_at timestamptz;

-- لا يُفعَّل حساب ممسوح ولا يعود عن المسح
CREATE FUNCTION users_erased_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.erased_at IS NOT NULL AND (NEW.erased_at IS NULL OR NEW.status <> 'disabled') THEN
    RAISE EXCEPTION 'erased account cannot be restored' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_erased BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION users_erased_guard();

/*
 * يمسح البيانات الشخصية لطالب في معاملة واحدة، ويعيد مفاتيح ملفات مستنداته ليحذفها الخادم بعد الالتزام.
 * يعمل بصلاحية المالك (SECURITY DEFINER) لأن الرسائل والسجل وسجل التدقيق إضافة فقط لدور التطبيق،
 * ويُستدعى من الخادم بفاعل staff فقط بعد فحص الصلاحية students.erase.
 *
 * يبقى: صف الطلب (الحالة والتخصص والجامعة والتواريخ) وأحداث الحالات بلا ملاحظات، ليبقى العدّ في التقارير.
 * يُحذف أو يُفرَّغ: الملف الشخصي، المستندات، الرسائل، النص الشخصي، أرقام CAS والتأشيرة، بيانات الاستفسارات
 * والاجتماعات، التوكنات وربط تيليجرام والإشعارات، ثم تُنقّى صفوف سجل التدقيق التي تحمل بياناته.
 */
CREATE FUNCTION erase_student(p_student uuid)
RETURNS TABLE (storage_key text, key_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text;
  v_name text;
  v_refs text[];
  v_apps uuid[];
  v_docs uuid[];
  v_inqs uuid[];
  v_meets uuid[];
  v_keys jsonb;
  v_counts jsonb;
BEGIN
  IF app_kind() <> 'staff' THEN
    RAISE EXCEPTION 'erase_student is for staff only' USING ERRCODE = '42501';
  END IF;
  SELECT u.email, u.full_name INTO v_email, v_name FROM users u
    WHERE u.id = p_student AND u.kind = 'student' AND u.erased_at IS NULL
    FOR UPDATE;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'student not found or already erased' USING ERRCODE = 'P0002';
  END IF;

  SELECT coalesce(array_agg(a.id), '{}') INTO v_apps FROM applications a WHERE a.student_id = p_student;
  SELECT coalesce(array_agg(d.id), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('k', d.storage_key, 'i', d.key_id)), '[]')
    INTO v_docs, v_keys FROM documents d WHERE d.student_id = p_student;
  SELECT coalesce(array_agg(i.id), '{}') INTO v_inqs FROM inquiries i
    WHERE i.student_id = p_student OR i.email = v_email;
  SELECT coalesce(array_agg(m.id), '{}') INTO v_meets FROM meetings m
    WHERE m.student_id = p_student OR m.inquiry_id = ANY (v_inqs);

  v_counts := jsonb_build_object('applications', cardinality(v_apps), 'documents', cardinality(v_docs),
                                 'inquiries', cardinality(v_inqs), 'meetings', cardinality(v_meets));

  DELETE FROM documents WHERE id = ANY (v_docs);
  DELETE FROM application_messages WHERE application_id = ANY (v_apps);
  UPDATE application_events
     SET note = NULL,
         actor_name = CASE WHEN actor_kind = 'student' THEN '—' ELSE actor_name END
   WHERE application_id = ANY (v_apps);
  UPDATE applications SET statement = NULL WHERE id = ANY (v_apps) AND statement IS NOT NULL;
  UPDATE application_post_offer SET cas_number = NULL, visa_reference = NULL
   WHERE application_id = ANY (v_apps) AND (cas_number IS NOT NULL OR visa_reference IS NOT NULL);
  DELETE FROM student_profiles WHERE user_id = p_student;

  UPDATE meetings
     SET topic = NULL, meeting_url = NULL, cancel_reason = NULL, attendee_timezone = NULL,
         status = CASE WHEN status = 'scheduled' THEN 'cancelled' ELSE status END,
         sequence = sequence + 1
   WHERE id = ANY (v_meets);
  DELETE FROM inquiry_notes WHERE inquiry_id = ANY (v_inqs);
  UPDATE inquiries
     SET full_name = '——', email = 'erased-' || id || '@erased.invalid', phone = NULL,
         message = NULL, timezone = NULL
   WHERE id = ANY (v_inqs);

  DELETE FROM refresh_tokens WHERE user_id = p_student;
  DELETE FROM account_tokens WHERE user_id = p_student;
  DELETE FROM totp_recovery_codes WHERE user_id = p_student;
  DELETE FROM telegram_links WHERE user_id = p_student;
  DELETE FROM telegram_link_codes WHERE user_id = p_student;
  -- إشعاراته، وإشعارات الموظفين التي تشير إليه (روابط باسمه أو بمعرّفات طلباته واستفساراته)
  v_refs := ARRAY[p_student::text] || v_apps::text[] || v_inqs::text[] || v_meets::text[];
  DELETE FROM notification_outbox o
   WHERE o.user_id = p_student OR o.to_email = v_email
      OR o.payload ->> 'studentName' = v_name OR o.payload ->> 'visitorName' = v_name
      OR EXISTS (SELECT 1 FROM unnest(v_refs) r WHERE o.payload::text LIKE '%' || r || '%');

  UPDATE users
     SET email = 'erased-' || id || '@erased.invalid', full_name = '—', phone = NULL,
         password_hash = '!erased', status = 'disabled', must_change_password = false,
         email_verified_at = NULL, invited_at = NULL, totp_secret = NULL, totp_enabled_at = NULL,
         totp_last_step = NULL, erasure_requested_at = NULL, erased_at = now(),
         permissions_version = permissions_version + 1, updated_at = now()
   WHERE id = p_student;

  -- تنقية سجل التدقيق (إضافة فقط لكل الأدوار): يُرفع الحارس داخل هذه المعاملة وحدها ثم يعود
  ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_change;
  UPDATE audit_logs
     SET before = CASE WHEN before IS NULL THEN NULL ELSE '{"erased": true}'::jsonb END,
         after = CASE WHEN after IS NULL THEN NULL ELSE '{"erased": true}'::jsonb END
   WHERE (entity IN ('users', 'student_profiles') AND entity_id = p_student::text)
      OR (entity = 'documents' AND entity_id = ANY (v_docs::text[]))
      OR (entity = 'inquiries' AND entity_id = ANY (v_inqs::text[]));
  UPDATE audit_logs
     SET before = before - 'topic' - 'meeting_url' - 'cancel_reason' - 'attendee_timezone',
         after = after - 'topic' - 'meeting_url' - 'cancel_reason' - 'attendee_timezone'
   WHERE entity = 'meetings' AND entity_id = ANY (v_meets::text[]);
  UPDATE audit_logs
     SET before = before - 'cas_number' - 'visa_reference',
         after = after - 'cas_number' - 'visa_reference'
   WHERE entity = 'application_post_offer'
     AND coalesce(after ->> 'application_id', before ->> 'application_id') = ANY (v_apps::text[]);
  -- عناوين IP التي سجّلها الطالب بنفسه
  UPDATE audit_logs SET ip = NULL WHERE actor_id = p_student AND ip IS NOT NULL;
  ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_change;

  INSERT INTO audit_logs (actor_id, actor_kind, action, entity, entity_id, after, request_id)
  VALUES (app_user_id(), app_kind(), 'erase', 'users', p_student::text, v_counts,
          nullif(current_setting('app.request_id', true), ''));

  RETURN QUERY SELECT k ->> 'k', k ->> 'i' FROM jsonb_array_elements(v_keys) AS k;
END $$;

REVOKE ALL ON FUNCTION erase_student(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erase_student(uuid) TO afaq_app;

-- Down Migration
DROP FUNCTION IF EXISTS erase_student(uuid);
DROP TRIGGER IF EXISTS users_erased ON users;
DROP FUNCTION IF EXISTS users_erased_guard();
ALTER TABLE users DROP COLUMN IF EXISTS erasure_requested_at, DROP COLUMN IF EXISTS erased_at;
