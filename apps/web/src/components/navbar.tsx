'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Menu, X } from 'lucide-react';
import { Brand, ThemeToggle } from './brand';
import { Button } from './ui/button';
import { accessToken } from '@/lib/api';
const nav = [
  ['How it works', '/#how-it-works'],
  ['Find a shop', '/shops'],
  ['List your shop', '/signup?role=technician'],
  ['FAQ', '/#faq'],
];
export default function Navbar() {
  const [open, toggle] = useState(false);
  const { data: signedIn } = useQuery({
    queryKey: ['signed-in'],
    queryFn: async () => !!(await accessToken()),
  });
  return (
    <header className="fg-top">
      <div className="fg-wrap fg-top-row">
        <Brand />
        <nav aria-label="Main" id="main-links" className={open ? 'is-open' : ''}>
          {nav.map(([name, path]) => (
            <Link key={path} href={path} onClick={() => toggle(false)}>
              {name}
            </Link>
          ))}
          {!signedIn && (
            <Link className="fg-mobile-login" href="/login">
              Log in
            </Link>
          )}
        </nav>
        <div className="fg-actions">
          <ThemeToggle />
          {!signedIn && (
            <Link href="/login" className="fg-login">
              Log in
            </Link>
          )}
          <Button asChild>
            <Link href={signedIn ? '/dashboard' : '/signup'}>
              {signedIn ? 'Dashboard' : 'Sign up'}
            </Link>
          </Button>
          <button
            className="fg-menu"
            aria-label="Navigation menu"
            aria-expanded={open}
            aria-controls="main-links"
            onClick={() => toggle(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
