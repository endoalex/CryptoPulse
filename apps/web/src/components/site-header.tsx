'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Activity, LayoutDashboard, Menu, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { apiFetch } from '@/lib/client';
import { Button } from './ui/button';
import { SearchCommand } from './search-command';
import { ThemeToggle } from './theme-toggle';

const NAV = [
  { href: '/', label: 'Overview' },
  { href: '/markets', label: 'Markets' },
  { href: '/exchanges', label: 'Exchanges' },
  { href: '/developers', label: 'API' },
  { href: '/pricing', label: 'Pricing' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState<{ displayName: string | null; email: string } | null>(null);

  useEffect(() => {
    apiFetch<{ user: { displayName: string | null; email: string } }>('/auth/me')
      .then((res) => setSession(res.user))
      .catch(() => setSession(null));
  }, [pathname]);

  return (
    <header className="sticky top-0 z-50 border-b border-edge bg-[rgb(var(--bg))]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 focus-ring rounded-md" aria-label="CryptoPulse home">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-mint-500/15 text-mint-400">
            <Activity size={18} strokeWidth={2.4} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-content">
            Crypto<span className="text-mint-400">Pulse</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {NAV.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm transition-colors focus-ring',
                  active ? 'bg-white/[0.06] text-content' : 'text-muted hover:text-content',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden sm:block">
            <SearchCommand />
          </div>
          <ThemeToggle />
          {session ? (
            <Link href="/dashboard">
              <Button variant="secondary" size="sm" className="hidden sm:inline-flex">
                <LayoutDashboard size={14} /> Dashboard
              </Button>
            </Link>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
                  Sign in
                </Button>
              </Link>
              <Link href="/register">
                <Button size="sm">Get API key</Button>
              </Link>
            </>
          )}
          <button
            className="rounded-lg p-2 text-muted hover:text-content md:hidden focus-ring"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle navigation"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-edge bg-[rgb(var(--panel))] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-white/[0.05] hover:text-content"
              >
                {item.label}
              </Link>
            ))}
            <Link href={session ? '/dashboard' : '/login'} onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2 text-sm text-mint-400">
              {session ? 'Dashboard' : 'Sign in'}
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
