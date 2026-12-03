'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CreditCard, KeyRound, LayoutDashboard, LogOut, Shield } from 'lucide-react';
import { cn } from '@/lib/cn';
import { apiFetch } from '@/lib/client';
import { Button } from './ui/button';

const NAV = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/developers', label: 'API keys', icon: KeyRound },
  { href: '/dashboard/billing', label: 'Billing', icon: CreditCard },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<{ displayName: string | null; email: string; roles: string[]; emailVerified: boolean } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'anonymous'>('loading');

  useEffect(() => {
    apiFetch<{ user: { displayName: string | null; email: string; roles: string[]; emailVerified: boolean } }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        setState('ready');
      })
      .catch(() => {
        setState('anonymous');
        router.replace('/login');
      });
  }, [router]);

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }).catch(() => undefined);
    router.replace('/');
    router.refresh();
  };

  if (state === 'loading') {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-48" />
        <div className="skeleton h-40 w-full" />
      </div>
    );
  }
  if (state === 'anonymous') return null;

  const isAdmin = user?.roles.some((r) => r === 'ADMIN' || r === 'SUPERADMIN');

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <aside className="space-y-4">
        <div className="panel p-4">
          <p className="truncate text-sm font-medium text-content">{user?.displayName ?? user?.email}</p>
          <p className="truncate text-2xs text-muted">{user?.email}</p>
          {user && !user.emailVerified && (
            <p className="mt-2 rounded-md border border-warn/30 bg-warn/10 px-2 py-1 text-2xs text-warn">
              Email not verified
            </p>
          )}
        </div>
        <nav className="panel flex flex-row gap-1 p-2 lg:flex-col" aria-label="Dashboard navigation">
          {NAV.map((item) => {
            const active = item.href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-xs transition-colors lg:flex-none',
                  active ? 'bg-white/[0.07] text-content' : 'text-muted hover:text-content',
                )}
              >
                <item.icon size={14} /> {item.label}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              className="flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted hover:text-content lg:flex-none"
            >
              <Shield size={14} /> Admin
            </Link>
          )}
        </nav>
        <Button variant="ghost" size="sm" className="w-full justify-start" onClick={logout}>
          <LogOut size={14} /> Sign out
        </Button>
      </aside>
      <section className="min-w-0">{children}</section>
    </div>
  );
}
