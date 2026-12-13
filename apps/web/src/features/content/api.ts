import { useQuery } from '@tanstack/react-query';
import type { MediaRow } from '@afaq/shared';
import { apiRequest } from '../../api/client';

export const MEDIA_PAGE_SIZE = 24;

/** صفحة من مكتبة الوسائط */
export const useMediaList = (search: string, page: number) => {
  const params = new URLSearchParams({ page: String(page), pageSize: String(MEDIA_PAGE_SIZE) });
  if (search) params.set('search', search);
  return useQuery({
    queryKey: ['admin', 'media', search, page],
    queryFn: () =>
      apiRequest<MediaRow[], { total: number }>('GET', `/api/v1/admin/media?${params}`),
  });
};
