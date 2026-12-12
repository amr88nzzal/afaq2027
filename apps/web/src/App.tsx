import { DirectionProvider, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dirOf, type Lang } from './i18n';
import { router as defaultRouter } from './routes';
import { theme } from './theme';

type Props = { router?: typeof defaultRouter };

export const App = ({ router = defaultRouter }: Props) => {
  const { i18n, t } = useTranslation();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }),
  );
  useEffect(() => {
    document.title = t('app.name');
  }, [t, i18n.language]);
  return (
    <DirectionProvider initialDirection={dirOf(i18n.language as Lang)} detectDirection={false}>
      <MantineProvider theme={theme} defaultColorScheme="auto">
        <Notifications position="top-center" />
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </MantineProvider>
    </DirectionProvider>
  );
};
