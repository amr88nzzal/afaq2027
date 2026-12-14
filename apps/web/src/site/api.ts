import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  CountryRow,
  MatchInput,
  MatchResponse,
  MatchResult,
  PublicBlock,
  PublicPost,
  PublicPostSummary,
  PublicSite,
  PostKind,
  ProgramSearch,
  PublicProgramDetail,
  PublicProgramRow,
  UniversityDetail,
  UniversityRow,
} from '@afaq/shared';
import { apiRequest, apiGet } from '../api/client';

export type PublicCountry = Omit<CountryRow, 'id' | 'isActive'>;
export type PublicUniversity = Omit<UniversityRow, 'isPublished' | 'updatedAt'>;
export type PublicUniversityDetail = Omit<UniversityDetail, 'isPublished' | 'updatedAt'>;
type Paged<T> = { data: T[]; meta?: { total: number; page: number; pageSize: number } };

const PUBLIC = { staleTime: 60_000 } as const;

/** الإعدادات والفقرات المفعّلة دفعة واحدة (تُخزَّن دقيقة كما يخزّنها الخادم) */
export const usePublicSite = () =>
  useQuery({
    queryKey: ['public', 'site'],
    queryFn: () => apiGet<PublicSite>('/api/v1/content/site'),
    ...PUBLIC,
  });

export const useBlock = (key: string): PublicBlock | undefined =>
  usePublicSite().data?.blocks.find((b) => b.key === key);

export const useCountries = () =>
  useQuery({
    queryKey: ['public', 'countries'],
    queryFn: () => apiGet<PublicCountry[]>('/api/v1/catalog/countries'),
    ...PUBLIC,
  });

export const useUniversities = (q: {
  search?: string;
  country?: string;
  page?: number;
  pageSize?: number;
}) => {
  const params = new URLSearchParams({
    page: String(q.page ?? 1),
    pageSize: String(q.pageSize ?? 24),
  });
  if (q.search) params.set('search', q.search);
  if (q.country) params.set('country', q.country);
  return useQuery({
    queryKey: ['public', 'universities', params.toString()],
    queryFn: () =>
      apiRequest<PublicUniversity[], Paged<never>['meta']>(
        'GET',
        `/api/v1/catalog/universities?${params}`,
      ) as Promise<Paged<PublicUniversity>>,
    placeholderData: keepPreviousData,
    ...PUBLIC,
  });
};

export const useUniversity = (slug: string) =>
  useQuery({
    queryKey: ['public', 'university', slug],
    queryFn: () => apiGet<PublicUniversityDetail>(`/api/v1/catalog/universities/${slug}`),
    retry: false,
    ...PUBLIC,
  });

export const usePosts = (kind: PostKind, page = 1, pageSize = 12) =>
  useQuery({
    queryKey: ['public', 'posts', kind, page, pageSize],
    queryFn: () =>
      apiRequest<PublicPostSummary[], Paged<never>['meta']>(
        'GET',
        `/api/v1/content/posts?kind=${kind}&page=${page}&pageSize=${pageSize}`,
      ) as Promise<Paged<PublicPostSummary>>,
    placeholderData: keepPreviousData,
    ...PUBLIC,
  });

export const usePost = (kind: PostKind, slug: string) =>
  useQuery({
    queryKey: ['public', 'post', kind, slug],
    queryFn: () => apiGet<PublicPost>(`/api/v1/content/posts/${kind}/${slug}`),
    retry: false,
    ...PUBLIC,
  });

export const PROGRAMS_PAGE_SIZE = 24;

/** بحث التخصصات بمعاملات الرابط نفسها؛ حد الرسوم يُرسل بعملة الدولة المختارة */
export const usePrograms = (q: ProgramSearch, currency: string | undefined) => {
  const params = new URLSearchParams({
    page: String(q.page ?? 1),
    pageSize: String(PROGRAMS_PAGE_SIZE),
  });
  if (q.q) params.set('search', q.q);
  for (const k of ['country', 'level', 'field', 'mode', 'university', 'sort'] as const) {
    const v = q[k];
    if (v) params.set(k, v);
  }
  if (q.intake) params.set('intake', String(q.intake));
  if (q.ielts) params.set('ielts', String(q.ielts));
  if (q.maxFee !== undefined && currency) {
    params.set('maxFee', String(q.maxFee));
    params.set('currency', currency);
  }
  return useQuery({
    queryKey: ['public', 'programs', params.toString()],
    queryFn: () =>
      apiRequest<PublicProgramRow[], Paged<never>['meta']>(
        'GET',
        `/api/v1/catalog/programs?${params}`,
      ) as Promise<Paged<PublicProgramRow>>,
    placeholderData: keepPreviousData,
    ...PUBLIC,
  });
};

export const useProgram = (university: string, slug: string) =>
  useQuery({
    queryKey: ['public', 'program', university, slug],
    queryFn: () =>
      apiGet<PublicProgramDetail>(`/api/v1/catalog/universities/${university}/programs/${slug}`),
    retry: false,
    ...PUBLIC,
  });

export const useProgramsByIds = (ids: string[]) =>
  useQuery({
    queryKey: ['public', 'programs-ids', ids.join(',')],
    queryFn: () => apiGet<PublicProgramRow[]>(`/api/v1/catalog/programs?ids=${ids.join(',')}`),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    ...PUBLIC,
  });

/** اقتراح التخصصات: POST كي لا يظهر المعدل والميزانية في الرابط */
export const fetchMatches = (input: MatchInput) =>
  apiRequest<MatchResult[], MatchResponse['meta']>(
    'POST',
    '/api/v1/catalog/programs/match',
    input,
  ) as Promise<MatchResponse>;
