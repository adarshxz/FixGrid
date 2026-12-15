import { createClient } from '@supabase/supabase-js';

export const firebase = process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase';
export const local = process.env.NEXT_PUBLIC_AUTH_MODE === 'local';
const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
let client: ReturnType<typeof createClient> | undefined;
export function supabase() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    throw Error('Supabase is not configured.');
  return (client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { flowType: 'pkce', detectSessionInUrl: false } },
  ));
}
export async function accessToken() {
  if (firebase) return (await import('./firebase')).token();
  return local
    ? sessionStorage.getItem('fixgrid-session')
    : (await supabase().auth.getSession()).data.session?.access_token;
}
export function destination(raw?: string | null) {
  if (!raw || !/^\/dashboard(?:[/?]|$)/.test(raw) || /[\\\r\n]/.test(raw)) return '/dashboard';
  return raw;
}
async function request(path: string, body?: unknown, method?: string) {
  const token = await accessToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + path, {
    headers,
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    body: form ? body : JSON.stringify(body),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      if (local) sessionStorage.removeItem('fixgrid-session');
      if (location.pathname.startsWith('/dashboard'))
        location.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
    }
    throw Error(result?.error?.message || 'Service unavailable. Please try again.');
  }
  if (firebase && token && (method ?? (body === undefined ? 'GET' : 'POST')) !== 'GET')
    void import('./firebase').then((m) => m.signal()).catch(() => {});
  return result;
}
export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  return (await request(path, body, method)).data;
}
export async function paged<T = any>(
  path: string,
  page = 1,
): Promise<{ data: T[]; total: number }> {
  return request(path + (path.includes('?') ? '&' : '?') + 'page=' + page);
}
export async function logout() {
  if (local) {
    await api('/auth/logout', {}).catch(() => {});
    sessionStorage.removeItem('fixgrid-session');
  } else if (firebase) {
    await (await import('./firebase')).auth().signOut();
  } else {
    const { error } = await supabase().auth.signOut({ scope: 'local' });
    if (error) throw error;
  }
  location.replace('/login');
}
