'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, paged } from '@/lib/api';

export function useData<T>(path: string | null) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: () => api<T>(path!),
    enabled: Boolean(path),
    retry: false,
  });
}

export function usePage<T>(path: string | null) {
  const [selection, select] = useState({ path, page: 1 });
  const page = path === selection.path ? selection.page : 1;
  const query = useQuery({
    queryKey: [path, page],
    queryFn: () => paged<T>(path!, page),
    enabled: !!path,
    retry: false,
  });
  return {
    ...query,
    rows: query.data?.data ?? [],
    total: query.data?.total ?? 0,
    page,
    setPage: (page: number) => select({ path, page }),
  };
}

// Small catalogs used as form options must include records on subsequent pages.
export function useOptions<T>(path: string | null) {
  return useQuery({
    queryKey: [path, 'options'],
    enabled: Boolean(path),
    queryFn: async () => {
      const { data, total } = await paged<T>(path!, 1);
      const rows = data.slice();
      for (let page = 2; rows.length < total; page++) {
        const next = await paged<T>(path!, page);
        if (!next.data.length) break;
        rows.push(...next.data);
      }
      return rows;
    },
    retry: false,
  });
}

export function useSave<T = unknown, R = unknown>(
  save: (payload: T) => Promise<R>,
  after?: (result: R) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: async (result) => {
      await client.invalidateQueries();
      after?.(result);
    },
    onError: () => {
      void client.invalidateQueries();
    },
  });
}

export function readText(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim();
}

export function paise(form: FormData, key: string) {
  return Math.round(Number(readText(form, key)) * 100);
}

export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
