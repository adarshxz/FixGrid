'use client';
import Link from 'next/link';
import { Sun, Moon } from 'lucide-react';
export function Mark() {
  return (
    <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true" fill="currentColor">
      <g fill="#38bdf8">
        <path d="M2 7a5 5 0 0 1 5-5h8v9H2zM18 2h13a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H18zM2 14h9v9H2zM2 26h9v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" />
        <path fill="#168ce9" d="M14 14h10v9H14z" />
      </g>
      <path
        d="M29 16v10m-5-5h10"
        stroke="#70dbff"
        strokeWidth="3.7"
        strokeLinecap="round"
        transform="translate(-1 6)"
      />
    </svg>
  );
}
export function Brand() {
  return (
    <Link href="/" className="fg-brand">
      <Mark />
      FixoWise
    </Link>
  );
}
let activeReveal: ViewTransition | undefined;

function toggleTheme(button: HTMLButtonElement) {
  const root = document.documentElement;
  function change() {
    const theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = theme;
    try {
      localStorage.setItem('fixgrid-theme', theme);
    } catch {
      // Keep the current page usable when browser storage is blocked.
    }
  }

  activeReveal?.skipTransition();
  if (
    !document.startViewTransition ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    change();
    return;
  }
  const rect = button.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty('--theme-origin', `${x}px ${y}px`);
  root.style.setProperty('--theme-radius', `${Math.ceil(radius)}px`);
  root.classList.add('theme-changing');
  const transition = document.startViewTransition(change);
  activeReveal = transition;
  void transition.finished.finally(() => {
    if (activeReveal !== transition) return;
    activeReveal = undefined;
    root.classList.remove('theme-changing');
    root.style.removeProperty('--theme-origin');
    root.style.removeProperty('--theme-radius');
  });
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="fg-theme"
      aria-label="Toggle color theme"
      title="Toggle color theme"
      onClick={(event) => toggleTheme(event.currentTarget)}
    >
      <Sun size={19} />
      <Moon size={19} />
    </button>
  );
}
