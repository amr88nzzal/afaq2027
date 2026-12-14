import {
  ActionIcon,
  Anchor,
  Box,
  Container,
  Divider,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import {
  IconBrandFacebook,
  IconBrandInstagram,
  IconBrandLinkedin,
  IconBrandTelegram,
  IconBrandTiktok,
  IconBrandWhatsapp,
  IconBrandX,
  IconBrandYoutube,
  IconClock,
  IconMail,
  IconMapPin,
  IconPhone,
} from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { whatsappLink, type SiteSettings } from '@afaq/shared';
import { loc } from '../pages/admin/catalog/format';
import { useBlock, useCountries, usePosts, usePublicSite } from './api';
import { BlockText } from './components';
import { useBrand, useLang, useLangParam } from './lang';

const SOCIAL: { key: keyof SiteSettings['social']; icon: ComponentType<{ size?: number }> }[] = [
  { key: 'facebook', icon: IconBrandFacebook },
  { key: 'instagram', icon: IconBrandInstagram },
  { key: 'x', icon: IconBrandX },
  { key: 'linkedin', icon: IconBrandLinkedin },
  { key: 'youtube', icon: IconBrandYoutube },
  { key: 'tiktok', icon: IconBrandTiktok },
  { key: 'telegram', icon: IconBrandTelegram },
];

/** رقم واتساب إلى رابط wa.me (أرقام فقط) */

/** تذييل الموقع العام: نبذة، روابط، الوجهات، التواصل والشبكات من الإعدادات */
export const SiteFooter = () => {
  const { t } = useTranslation();
  const lang = useLang();
  const lp = useLangParam();
  const brand = useBrand();
  const site = usePublicSite();
  const about = useBlock('footer.about');
  const countries = useCountries();
  const pages = usePosts('page', 1, 20);
  const contact = site.data?.settings.contact;
  const social = site.data?.settings.social;
  const address = contact ? loc(lang, contact.addressAr ?? null, contact.addressEn ?? null) : '';
  const hours = contact ? loc(lang, contact.hoursAr ?? null, contact.hoursEn ?? null) : '';

  return (
    <Box component="footer" className="site-footer" mt="xl" pt="xl" pb="lg">
      <Container size="lg">
        <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="xl">
          <Stack gap="xs">
            <Title order={2} fz="lg">
              {brand}
            </Title>
            {about && (about.bodyAr || about.bodyEn) ? (
              <BlockText block={about} />
            ) : (
              <Text size="sm" c="dimmed">
                {t('app.tagline')}
              </Text>
            )}
          </Stack>

          <Stack gap="xs" component="nav" aria-labelledby="footer-links">
            <Title order={2} fz="md" id="footer-links">
              {t('site.footer.links')}
            </Title>
            <Anchor
              size="sm"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/programs" params={lp} />}
            >
              {t('site.nav.programs')}
            </Anchor>
            <Anchor size="sm" renderRoot={(p) => <Link {...p} to="/{-$lang}/match" params={lp} />}>
              {t('site.tools.matchTitle')}
            </Anchor>
            <Anchor size="sm" renderRoot={(p) => <Link {...p} to="/{-$lang}/costs" params={lp} />}>
              {t('site.tools.costsTitle')}
            </Anchor>
            <Anchor
              size="sm"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/universities" params={lp} />}
            >
              {t('site.nav.universities')}
            </Anchor>
            <Anchor
              size="sm"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/articles" params={lp} />}
            >
              {t('site.nav.articles')}
            </Anchor>
            <Anchor
              size="sm"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/consultation" params={lp} />}
            >
              {t('site.nav.consultation')}
            </Anchor>
            {pages.data?.data.map((p) => (
              <Anchor
                key={p.slug}
                size="sm"
                renderRoot={(props) => (
                  <Link {...props} to="/{-$lang}/pages/$slug" params={{ ...lp, slug: p.slug }} />
                )}
              >
                {loc(lang, p.titleAr, p.titleEn)}
              </Anchor>
            ))}
            <Anchor
              size="sm"
              renderRoot={(p) => <Link {...p} to="/{-$lang}/privacy" params={lp} />}
            >
              {t('account.privacy.title')}
            </Anchor>
          </Stack>

          <Stack gap="xs" component="nav" aria-labelledby="footer-destinations">
            <Title order={2} fz="md" id="footer-destinations">
              {t('site.home.destinations')}
            </Title>
            {(countries.data ?? []).map((c) => (
              <Anchor
                key={c.code}
                size="sm"
                renderRoot={(p) => (
                  <Link
                    {...p}
                    to="/{-$lang}/destinations/$code"
                    params={{ ...lp, code: c.code.toLowerCase() }}
                  />
                )}
              >
                {t('site.destination.studyIn', { country: loc(lang, c.nameAr, c.nameEn) })}
              </Anchor>
            ))}
          </Stack>

          <Stack gap="xs">
            <Title order={2} fz="md">
              {t('site.footer.contact')}
            </Title>
            {contact?.email && (
              <Group gap="xs" wrap="nowrap">
                <IconMail size={16} aria-hidden />
                <Anchor size="sm" href={`mailto:${contact.email}`} dir="ltr">
                  {contact.email}
                </Anchor>
              </Group>
            )}
            {contact?.phone && (
              <Group gap="xs" wrap="nowrap">
                <IconPhone size={16} aria-hidden />
                <Anchor size="sm" href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} dir="ltr">
                  {contact.phone}
                </Anchor>
              </Group>
            )}
            {contact?.whatsapp && whatsappLink(contact.whatsapp) && (
              <Group gap="xs" wrap="nowrap">
                <IconBrandWhatsapp size={16} aria-hidden />
                <Anchor
                  size="sm"
                  href={whatsappLink(contact.whatsapp) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('site.footer.whatsapp', { phone: contact.whatsapp })}
                  dir="ltr"
                >
                  {contact.whatsapp}
                </Anchor>
              </Group>
            )}
            {address && (
              <Group gap="xs" wrap="nowrap" align="flex-start">
                <IconMapPin size={16} aria-hidden />
                <Text size="sm">{address}</Text>
              </Group>
            )}
            {hours && (
              <Group gap="xs" wrap="nowrap" align="flex-start">
                <IconClock size={16} aria-hidden />
                <Text size="sm">{hours}</Text>
              </Group>
            )}
            {social && (
              <Group gap="xs" mt="xs">
                {SOCIAL.filter((s) => social[s.key]).map(({ key, icon: Icon }) => (
                  <ActionIcon
                    key={key}
                    component="a"
                    href={social[key]!}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="default"
                    size="lg"
                    radius="xl"
                    aria-label={t(`site.social.${key}`)}
                  >
                    <Icon size={18} />
                  </ActionIcon>
                ))}
              </Group>
            )}
          </Stack>
        </SimpleGrid>
        <Divider my="lg" />
        <Text size="xs" c="dimmed" ta="center">
          {t('site.footer.rights', { year: new Date().getFullYear(), brand })}
        </Text>
      </Container>
    </Box>
  );
};
