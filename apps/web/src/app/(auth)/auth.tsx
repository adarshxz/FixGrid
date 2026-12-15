'use client';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { credentials, signup } from '@fixgrid/shared';
import { useRef, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, LockKeyhole, UserRound, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, destination, firebase, local, supabase } from '@/lib/api';

const titles = {
  login: 'Welcome back',
  signup: 'Create your account',
  'forgot-password': 'Forgot your password?',
  'reset-password': 'Choose a new password',
  'auth/callback': 'Confirming your email',
};
type FormData = { name: string; email: string; password: string; technician: boolean };
export default function Auth({ mode }: { mode: keyof typeof titles }) {
  const query = useSearchParams(),
    next = destination(query?.get('next'));
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    started = useRef(false);
  const create = mode === 'signup',
    login = mode === 'login',
    forgot = mode === 'forgot-password',
    reset = mode === 'reset-password',
    callback = mode === 'auth/callback';
  const schema = create
    ? signup
    : forgot
      ? credentials.pick({ email: true })
      : reset
        ? credentials.pick({ password: true })
        : credentials;
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema) as any,
    defaultValues: create ? { technician: query?.get('role') === 'technician' } : {},
  });
  const technician = useWatch({ control, name: 'technician' });
  useEffect(() => {
    if (!callback || started.current) return;
    started.current = true;
    void (async () => {
      const code = query?.get('code');
      if (!code || local || firebase)
        throw Error(
          'This link is incomplete. Open the latest email on the device you signed up with.',
        );
      const { error } = await supabase().auth.exchangeCodeForSession(code);
      if (error) throw error;
      location.replace(query?.get('recovery') === '1' ? '/reset-password' : next);
    })().catch((e) => setError(e.message));
  }, [callback, next, query]);
  async function submit(data: FormData) {
    setMessage('');
    setError('');
    try {
      if (local) {
        if (reset || forgot)
          throw Error(
            'Email recovery requires a configured Supabase project. It is unavailable in local development.',
          );
        const { token } = await api(create ? '/auth/register' : '/auth/login', data);
        sessionStorage.setItem('fixgrid-session', token);
      } else if (firebase) {
        const notice = await (await import('@/lib/firebase')).submitFirebase(mode, data);
        if (notice) {
          setMessage(notice);
          return;
        }
      } else {
        const auth = supabase().auth;
        const redirect = location.origin + '/auth/callback';
        if (forgot) {
          const { error } = await auth.resetPasswordForEmail(data.email, {
            redirectTo: redirect + '?recovery=1',
          });
          if (error) throw error;
          setMessage('Check your email for a reset link. Open it in this browser.');
          return;
        } else if (reset) {
          const { error } = await auth.updateUser({ password: data.password });
          if (error) throw error;
        } else if (create) {
          const { error, data: result } = await auth.signUp({
            email: data.email,
            password: data.password,
            options: {
              data: { name: data.name, technician: data.technician },
              emailRedirectTo: redirect + '?next=' + encodeURIComponent(next),
            },
          });
          if (error) throw error;
          if (!result.session) {
            setMessage('Check your email and open the confirmation link in this browser.');
            return;
          }
        } else {
          const { error } = await auth.signInWithPassword(data);
          if (error) throw error;
        }
      }
      const user = await api('/auth/me');
      location.assign(user.role === 'CUSTOMER' ? next : '/dashboard');
    } catch (e) {
      if (firebase && e && typeof e === 'object' && 'code' in e) {
        const code = String(e.code);
        setError(
          code === 'auth/too-many-requests'
            ? 'Too many attempts. Please try again later.'
            : code === 'auth/invalid-credential'
              ? 'Invalid email or password.'
              : code === 'auth/email-already-in-use'
                ? 'Try signing in or resetting your password.'
                : 'Could not complete the request. Check your connection and try signing in again.',
        );
        return;
      }
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    }
  }
  const field = (
    key: 'email' | 'password' | 'name',
    label: string,
    type: string,
    complete: string,
  ) => (
    <label className="grid gap-2 text-sm font-medium">
      {label}
      <input
        {...register(key)}
        required
        type={type}
        autoComplete={complete}
        className="text-base bg-[var(--bg)] border border-[var(--border)] rounded-lg h-12 px-3"
      />
      {errors[key] && <span className="text-red-400 text-sm">{errors[key]?.message}</span>}
    </label>
  );
  return (
    <section className="w-full max-w-[440px] rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-9">
      <LockKeyhole className="text-[var(--link)] mb-5" />
      <h1 className="text-[28px] leading-tight font-semibold tracking-tight mb-6">
        {titles[mode]}
      </h1>
      {error && (
        <p role="alert" className="mb-5 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-[var(--link)] mb-5">
          {message}
        </p>
      )}
      {!callback && !message && (
        <form onSubmit={handleSubmit(submit)} className="grid gap-5">
          {create && (
            <>
              <div className="flex gap-2">
                {[false, true].map((value) => (
                  <Button
                    type="button"
                    className="flex-1"
                    variant={technician === value ? 'default' : 'outline'}
                    key={String(value)}
                    onClick={() => setValue('technician', value)}
                    aria-pressed={technician === value}
                  >
                    {value ? <Store size={16} /> : <UserRound size={16} />}
                    {value ? 'Repair shop' : 'Customer'}
                  </Button>
                ))}
              </div>
              {field('name', 'Full name', 'text', 'name')}
            </>
          )}
          {!reset && field('email', 'Email', 'email', 'email')}
          {!forgot &&
            field(
              'password',
              reset ? 'New password' : 'Password',
              'password',
              login ? 'current-password' : 'new-password',
            )}
          {login && (
            <Link className="text-sm text-[var(--link)] justify-self-end" href="/forgot-password">
              Forgot password?
            </Link>
          )}
          <Button size="lg" disabled={isSubmitting}>
            {isSubmitting
              ? 'Please wait…'
              : create
                ? 'Create account'
                : forgot
                  ? 'Send reset link'
                  : reset
                    ? 'Update password'
                    : 'Log in'}{' '}
            <ArrowRight size={17} />
          </Button>
        </form>
      )}
      <div className="text-sm text-[var(--muted)] text-center mt-6">
        {login ? 'New to FixoWise? ' : create ? 'Already registered? ' : ''}
        <Link
          className="text-[var(--link)] font-medium"
          href={(login ? '/signup' : '/login') + '?next=' + encodeURIComponent(next)}
        >
          {login ? 'Sign up' : 'Log in'}
        </Link>
      </div>
      {local && (
        <p className="mt-5 pt-4 border-t border-[var(--border)] text-center text-xs text-[var(--muted)]">
          Local development · Demo accounts use fictional data
        </p>
      )}
    </section>
  );
}
