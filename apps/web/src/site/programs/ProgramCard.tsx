import {
  ActionIcon,
  Anchor,
  Badge,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconBookmark, IconBookmarkFilled, IconMapPin } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SHORTLIST_MAX, type PublicProgramRow } from '@afaq/shared';
import { track } from '../../analytics';
import { countryName } from '../../features/applications/format';
import { loc, monthName, money } from '../../pages/admin/catalog/format';
import { notify } from '../../ui/notify';
import { UniversityLogo } from '../components';
import { useLang, useLangParam } from '../lang';
import { shortlist, useShortlist } from './shortlist';

export const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <Text size="xs" c="dimmed">
      {label}
    </Text>
    <Text size="sm" fw={500}>
      {value}
    </Text>
  </div>
);

/** وقائع التخصص المعروفة فقط (الناقص لا يظهر بدل أن يظهر «غير محدد») */
export const programFacts = (
  p: Pick<
    PublicProgramRow,
    'durationMonths' | 'tuitionFee' | 'currency' | 'ieltsOverall' | 'intakes'
  >,
  t: (k: string, o?: Record<string, unknown>) => string,
  lang: string,
) =>
  [
    p.durationMonths && {
      label: t('site.university.duration'),
      value: t('site.university.months', { count: p.durationMonths }),
    },
    p.tuitionFee != null &&
      p.currency && {
        label: t('site.university.fee'),
        value: money(lang, p.tuitionFee, p.currency),
      },
    p.ieltsOverall != null && { label: t('site.university.ielts'), value: String(p.ieltsOverall) },
    p.intakes.length > 0 && {
      label: t('site.university.intakes'),
      value: p.intakes.map((m) => monthName(lang, m)).join('، '),
    },
  ].filter((f): f is { label: string; value: string } => !!f);

/** زر «احفظ للمقارنة» (مفتاح تبديل بحالة مضغوطة لقارئ الشاشة) */
export const SaveButton = ({ id, name }: { id: string; name: string }) => {
  const { t } = useTranslation();
  const ids = useShortlist();
  const saved = ids.includes(id);
  const label = saved ? t('site.programs.unsave', { name }) : t('site.programs.save', { name });
  return (
    <Tooltip label={saved ? t('site.programs.saved') : t('site.programs.saveShort')}>
      <ActionIcon
        className="site-card-action"
        variant={saved ? 'light' : 'subtle'}
        size="lg"
        aria-pressed={saved}
        aria-label={label}
        onClick={() => {
          if (saved) return shortlist.remove(id);
          if (!shortlist.add(id)) {
            notify({ color: 'yellow', message: t('site.programs.full', { max: SHORTLIST_MAX }) });
            return;
          }
          track('shortlist_add');
        }}
      >
        {saved ? (
          <IconBookmarkFilled size={20} aria-hidden />
        ) : (
          <IconBookmark size={20} aria-hidden />
        )}
      </ActionIcon>
    </Tooltip>
  );
};

/** بطاقة تخصص في نتائج البحث: الاسم رابط لصفحته، وجامعته ووقائعه وزر الحفظ */
export const ProgramCard = ({
  p,
  headingLevel = 2,
  extra,
}: {
  p: PublicProgramRow;
  headingLevel?: 2 | 3;
  /** محتوى إضافي أسفل البطاقة (أسباب الملاءمة في «اقترح لي تخصصاً») */
  extra?: ReactNode;
}) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const name = loc(lang, p.nameAr, p.nameEn);
  const uni = p.university;
  const city = loc(lang, uni.cityAr, uni.cityEn);
  const facts = programFacts(p, t, lang);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <Card withBorder radius="md" padding="lg" component="article" className="site-card">
      <Stack gap="sm" h="100%">
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
          <Group gap="xs">
            <Badge variant="light">{t(`catalog.levels.${p.level}`)}</Badge>
            <Badge variant="outline" color="gray">
              {t(`catalog.fields.${p.field}`)}
            </Badge>
            {p.studyMode !== 'full_time' && (
              <Badge variant="outline" color="gray">
                {t(`catalog.modes.${p.studyMode}`)}
              </Badge>
            )}
          </Group>
          <SaveButton id={p.id} name={name} />
        </Group>
        <Heading className="site-program-title">
          <Anchor
            renderRoot={(props) => (
              <Link
                {...props}
                to="/{-$lang}/universities/$slug/programs/$program"
                params={{ ...lp, slug: uni.slug, program: p.slug }}
              />
            )}
            fw={700}
            fz="lg"
            className="site-card-link site-display"
          >
            {name}
          </Anchor>
        </Heading>
        <Group gap="sm" wrap="nowrap">
          <UniversityLogo id={uni.logoMediaId} size={36} />
          <Stack gap={0} miw={0}>
            <Text size="sm" fw={500} lineClamp={1}>
              {loc(lang, uni.nameAr, uni.nameEn)}
            </Text>
            <Group gap={4} wrap="nowrap">
              <IconMapPin size={14} aria-hidden />
              <Text size="xs" c="dimmed" lineClamp={1}>
                {[city, countryName(lang, uni.countryCode)].filter(Boolean).join('، ')}
              </Text>
            </Group>
          </Stack>
        </Group>
        {facts.length > 0 && (
          <SimpleGrid cols={2} spacing="xs" mt="auto">
            {facts.map((f) => (
              <Fact key={f.label} {...f} />
            ))}
          </SimpleGrid>
        )}
        {extra}
      </Stack>
    </Card>
  );
};
