import { Anchor, Button, Container, Group, SimpleGrid, Skeleton, Text } from '@mantine/core';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { destinationBlockKey, mediaUrl, PAGE_META } from '@afaq/shared';
import { loc } from '../pages/admin/catalog/format';
import { useBlock, useCountries, useUniversities } from './api';
import { BlockText, PageHeader, Section, UniversityCard } from './components';
import { usePageMeta } from './head';
import { useLang, useLangParam } from './lang';
import { SiteNotFound } from './NotFound';

/** صفحة الوجهة: نص الفقرة destination.<code> إن كتبها المحرر، وجامعات الدولة */
export const DestinationPage = ({ code }: { code: string }) => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const countries = useCountries();
  const country = countries.data?.find((c) => c.code === code.toUpperCase());
  const block = useBlock(destinationBlockKey(code));
  const unis = useUniversities({ country: code.toUpperCase(), pageSize: 12 });
  const name = country ? loc(lang, country.nameAr, country.nameEn) : '';
  const meta = PAGE_META.destination[lang];
  usePageMeta(
    name ? meta.title.replace('{country}', name) : null,
    name ? meta.description.replace('{country}', name) : null,
  );

  if (countries.isSuccess && !country) return <SiteNotFound />;
  if (!country) {
    return (
      <Container size="lg" py="xl">
        <Skeleton h={120} />
      </Container>
    );
  }
  const total = unis.data?.meta?.total ?? 0;
  return (
    <>
      <PageHeader
        cover={block?.mediaId ? mediaUrl(block.mediaId) : null}
        banner={block?.mediaId ? undefined : '/images/section-destinations.webp'}
        title={
          loc(lang, block?.titleAr ?? null, block?.titleEn ?? null) ||
          meta.title.replace('{country}', name)
        }
        description={meta.description.replace('{country}', name)}
      >
        <Group mt="sm">
          <Button
            color="gold.4"
            renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
          >
            {t('site.nav.consultation')}
          </Button>
        </Group>
      </PageHeader>
      <Container size="lg">
        {block && (block.bodyAr || block.bodyEn) && (
          <Section title={t('site.destination.about', { country: name })} id="about-destination">
            <BlockText block={block} />
          </Section>
        )}
        <Section
          title={t('site.destination.universities', { country: name })}
          id="destination-universities"
          action={
            total > 12 ? (
              <Anchor
                renderRoot={(p) => (
                  <Link
                    {...p}
                    to="/{-$lang}/universities"
                    params={lp}
                    search={{ country: country.code }}
                  />
                )}
              >
                {t('site.home.allUniversities')}
              </Anchor>
            ) : undefined
          }
        >
          {unis.isPending ? (
            <Skeleton h={140} />
          ) : unis.data?.data.length ? (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
              {unis.data.data.map((u) => (
                <UniversityCard key={u.slug} uni={u} />
              ))}
            </SimpleGrid>
          ) : (
            <Text c="dimmed">{t('site.directory.empty')}</Text>
          )}
        </Section>
      </Container>
    </>
  );
};
