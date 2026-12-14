import { DirectionProvider, MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dirOf, type Lang } from './i18n';
import { router as defaultRouter } from './routes';
import { theme } from './theme';
import { AppDatesProvider } from './ui/dates';

type Props = { router?: typeof defaultRouter };

export const App = ({ router = defaultRouter }: Props) => {
  const { i18n } = useTranslation();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }),
  );
  return (
    <DirectionProvider initialDirection={dirOf(i18n.language as Lang)} detectDirection={false}>
      <MantineProvider theme={theme} defaultColorScheme="auto">
        <Notifications position="top-center" />
        <AppDatesProvider>
          <ModalsProvider>
            <QueryClientProvider client={queryClient}>
              <RouterProvider router={router} />
            </QueryClientProvider>
          </ModalsProvider>
        </AppDatesProvider>
      </MantineProvider>
    </DirectionProvider>
  );
};
