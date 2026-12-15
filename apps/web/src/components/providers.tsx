'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { firebase, local, supabase } from '@/lib/api';
export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 5000, refetchInterval: 30000 } },
      }),
  );
  const dashboard = usePathname()?.startsWith('/dashboard');
  useEffect(() => {
    if (dashboard && firebase) {
      let disposed = false;
      let stop: (() => void) | undefined;
      void import('@/lib/firebase').then((m) => {
        if (!disposed) stop = m.subscribe(() => void client.invalidateQueries());
      });
      return () => {
        disposed = true;
        stop?.();
      };
    }
    if (!dashboard || local || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    const service = supabase();
    const refresh = () => void client.invalidateQueries();
    const channel = service
      .channel('fixgrid-updates')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'repair_status_history' },
        refresh,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, refresh)
      .subscribe();
    return () => {
      void service.removeChannel(channel);
    };
  }, [dashboard, client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
