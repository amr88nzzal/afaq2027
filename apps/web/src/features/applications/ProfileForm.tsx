import {
  Button,
  Fieldset,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EDUCATION_LEVELS,
  ENGLISH_TESTS,
  GENDERS,
  PROGRAM_LEVELS,
  REQUIRED_PROFILE_FIELDS,
  type StudentProfile,
  type StudentProfileInput,
} from '@afaq/shared';
import { countryOptions } from './format';
import { DateField } from '../../ui/dates';

type Props = {
  profile: StudentProfile;
  busy: boolean;
  onSubmit: (input: StudentProfileInput) => void;
  onCancel?: () => void;
};

const nn = (v: string | null | undefined) => (v ? v : null);

/** نموذج الملف الشخصي: مشترك بين بوابة الطالب وتعديل الموظف */
export const ProfileForm = ({ profile, busy, onSubmit, onCancel }: Props) => {
  const { t, i18n } = useTranslation();
  const [f, setF] = useState(profile);
  const set = <K extends keyof StudentProfile>(k: K, v: StudentProfile[K]) =>
    setF((p) => ({ ...p, [k]: v }));
  const required = new Set<string>(REQUIRED_PROFILE_FIELDS);
  const hint = (k: string) => (required.has(k) ? t('applications.profile.required') : undefined);
  const label = (k: string) => t(`applications.profile.${k}`);
  const countries = countryOptions(i18n.language);
  const opts = (group: string, values: readonly string[]) =>
    values.map((v) => ({ value: v, label: t(`${group}.${v}`) }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      fullName: f.fullName,
      phone: nn(f.phone),
      dateOfBirth: nn(f.dateOfBirth),
      gender: f.gender,
      nationality: f.nationality,
      residenceCountry: f.residenceCountry,
      city: nn(f.city),
      educationLevel: f.educationLevel,
      institution: nn(f.institution),
      gpa: nn(f.gpa),
      graduationYear: f.graduationYear,
      englishTest: f.englishTest,
      englishScore: f.englishScore,
      preferredLevel: f.preferredLevel,
      about: nn(f.about),
    });
  };

  return (
    <form onSubmit={submit}>
      <Stack>
        <Fieldset legend={t('applications.profile.personal')}>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label={label('fullName')}
              value={f.fullName}
              onChange={(e) => set('fullName', e.currentTarget.value)}
              required
              minLength={2}
              maxLength={200}
            />
            <TextInput label={label('email')} value={f.email} readOnly disabled />
            <TextInput
              label={label('phone')}
              description={hint('phone')}
              type="tel"
              dir="ltr"
              value={f.phone ?? ''}
              onChange={(e) => set('phone', e.currentTarget.value)}
              maxLength={30}
            />
            <DateField
              label={label('dateOfBirth')}
              description={hint('dateOfBirth')}
              value={f.dateOfBirth}
              onChange={(v) => set('dateOfBirth', v)}
              max={new Date().toISOString().slice(0, 10)}
              defaultDate={`${new Date().getFullYear() - 18}-01-01`}
            />
            <Select
              label={label('gender')}
              data={opts('applications.genders', GENDERS)}
              value={f.gender}
              onChange={(v) => set('gender', v as StudentProfile['gender'])}
              clearable
            />
            <Select
              label={label('nationality')}
              description={hint('nationality')}
              data={countries}
              value={f.nationality}
              onChange={(v) => set('nationality', v)}
              searchable
              clearable
            />
            <Select
              label={label('residenceCountry')}
              data={countries}
              value={f.residenceCountry}
              onChange={(v) => set('residenceCountry', v)}
              searchable
              clearable
            />
            <TextInput
              label={label('city')}
              value={f.city ?? ''}
              onChange={(e) => set('city', e.currentTarget.value)}
              maxLength={100}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend={t('applications.profile.education')}>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Select
              label={label('educationLevel')}
              description={hint('educationLevel')}
              data={opts('applications.educationLevels', EDUCATION_LEVELS)}
              value={f.educationLevel}
              onChange={(v) => set('educationLevel', v as StudentProfile['educationLevel'])}
              clearable
            />
            <TextInput
              label={label('institution')}
              value={f.institution ?? ''}
              onChange={(e) => set('institution', e.currentTarget.value)}
              maxLength={200}
            />
            <TextInput
              label={label('gpa')}
              value={f.gpa ?? ''}
              onChange={(e) => set('gpa', e.currentTarget.value)}
              maxLength={20}
            />
            <NumberInput
              label={label('graduationYear')}
              value={f.graduationYear ?? ''}
              onChange={(v) => set('graduationYear', typeof v === 'number' ? v : null)}
              min={1960}
              max={2100}
              allowDecimal={false}
              thousandSeparator={false}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend={t('applications.profile.english')}>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Select
              label={label('englishTest')}
              data={opts('applications.englishTests', ENGLISH_TESTS)}
              value={f.englishTest}
              onChange={(v) => set('englishTest', v as StudentProfile['englishTest'])}
              clearable
            />
            <NumberInput
              label={label('englishScore')}
              value={f.englishScore ?? ''}
              onChange={(v) => set('englishScore', typeof v === 'number' ? v : null)}
              min={0}
              max={200}
              step={0.5}
              decimalScale={1}
              disabled={!f.englishTest || f.englishTest === 'none'}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend={t('applications.profile.preferences')}>
          <Stack>
            <Select
              label={label('preferredLevel')}
              data={opts('catalog.levels', PROGRAM_LEVELS)}
              value={f.preferredLevel}
              onChange={(v) => set('preferredLevel', v as StudentProfile['preferredLevel'])}
              clearable
              maw={320}
            />
            <Textarea
              label={label('about')}
              value={f.about ?? ''}
              onChange={(e) => set('about', e.currentTarget.value)}
              autosize
              minRows={3}
              maxLength={2000}
            />
          </Stack>
        </Fieldset>

        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              {t('portal.cancel')}
            </Button>
          )}
          <Button type="submit" loading={busy}>
            {t('portal.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
