import { Brand, ThemeToggle } from '@/components/brand';
import { Suspense } from 'react';
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,#179bfc12,transparent_60%)]">
      <header className="flex items-center justify-between max-w-7xl mx-auto px-6 h-20">
        <Brand />
        <ThemeToggle />
      </header>
      <main className="grid justify-items-center p-5 pt-[8vh]">
        <Suspense fallback="Loading…">{children}</Suspense>
      </main>
    </div>
  );
}
