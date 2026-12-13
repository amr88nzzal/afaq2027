import { Alert, Center, Container, Loader } from '@mantine/core';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Permission, UserKind } from '@afaq/shared';
import { authStore, canAny, useAuth } from './store';

/** مدير النظام بلا تحقق ثنائي يُوجَّه إلى إعداده (والخادم يرفض غيره) */
export const MFA_SETUP_PATH = '/admin/security';

/** permission: صلاحية واحدة أو قائمة يكفي إحداها */
type Props = { kind: UserKind; permission?: Permission | Permission[]; children: ReactNode };

/**
 * حارس الواجهة: يوجّه لصفحة الدخول المناسبة أو لتغيير كلمة المرور المؤقتة.
 * هذا للتجربة فقط؛ الحماية الفعلية على الخادم.
 * التوجيه مرة واحدة لكل تركيب: الشجرة القديمة تبقى معروضة أثناء الانتقال،
 * فلو أُعيد التوجيه مع كل عرض لدخلنا حلقة.
 */
export const RequireAuth = ({ kind, permission, children }: Props) => {
  const auth = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const from = useRef(location.href);
  const redirected = useRef(false);

  const target =
    auth.status === 'anonymous'
      ? kind === 'staff'
        ? '/admin/login'
        : '/login'
      : auth.status === 'authenticated' && auth.user.mustChangePassword
        ? '/account/password'
        : auth.status === 'authenticated' &&
            auth.user.mfaSetupRequired &&
            location.pathname !== MFA_SETUP_PATH
          ? MFA_SETUP_PATH
          : null;

  useEffect(() => {
    if (auth.status === 'loading') void authStore.restore();
  }, [auth.status]);

  useEffect(() => {
    // وصلنا للوجهة: يُسمح بتوجيه جديد لاحقاً (مثل التنقل بعيداً عن إعداد التحقق الثنائي)
    if (!target) {
      redirected.current = false;
      return;
    }
    if (redirected.current) return;
    redirected.current = true;
    void navigate({
      to: target,
      search:
        target === '/account/password' || target === MFA_SETUP_PATH
          ? undefined
          : { redirect: from.current },
      replace: true,
    });
  }, [target, navigate]);

  if (auth.status !== 'authenticated' || target) {
    return (
      <Center py="xl">
        <Loader aria-label={t('auth.loading')} />
      </Center>
    );
  }
  if (auth.user.kind !== kind || (permission && !canAny(auth.user, permission))) {
    return (
      <Container size="sm" py="xl">
        <Alert color="red" role="alert">
          {t('auth.forbidden')}
        </Alert>
      </Container>
    );
  }
  return <>{children}</>;
};
