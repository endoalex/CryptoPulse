'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';

interface MeResponse {
  id: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  roles: string[];
  isDeveloper: boolean;
  subscription: { plan: string; planName: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean };
}

export default function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<MeResponse>('/users/me'),
  });
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch<Array<{ id: string; title: string; body: string | null; createdAt: string; readAt: string | null }>>('/users/me/notifications'),
  });
  const favorites = useQuery({
    queryKey: ['favorites'],
    queryFn: () => apiFetch<Array<{ asset: { symbol: string; name: string; slug: string } }>>('/users/me/favorites'),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-8 w-40" />
        <div className="skeleton h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-content">Overview</h1>
        <p className="text-xs text-muted">Account, plan and account-level activity.</p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Current plan</CardTitle>
            <Badge tone="info">{data?.subscription.planName ?? 'Free'}</Badge>
          </CardHeader>
          <CardBody className="pt-2 text-xs text-muted">
            <p>Status: <span className="text-content">{data?.subscription.status ?? 'ACTIVE'}</span></p>
            <p className="mt-1">
              Renews: <span className="text-content">{formatDateTime(data?.subscription.currentPeriodEnd)}</span>
            </p>
            <Link href="/dashboard/billing" className="mt-3 inline-block text-mint-400 hover:underline">
              Manage billing →
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <Badge tone={data?.emailVerified ? 'up' : 'warn'}>{data?.emailVerified ? 'verified' : 'unverified'}</Badge>
          </CardHeader>
          <CardBody className="pt-2 text-xs text-muted">
            <p className="truncate">{data?.email}</p>
            <p className="mt-1">Roles: <span className="text-content">{data?.roles.join(', ')}</span></p>
            {!data?.emailVerified && <ResendVerification />}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Favorites</CardTitle>
            <Badge>{favorites.data?.length ?? 0}</Badge>
          </CardHeader>
          <CardBody className="pt-2 text-xs text-muted">
            {(favorites.data ?? []).length === 0 && <p>Star assets on the market table to build your watchlist.</p>}
            <div className="flex flex-wrap gap-1.5">
              {(favorites.data ?? []).map((f) => (
                <Link key={f.asset.symbol} href={`/coins/${f.asset.slug}`} className="rounded-md bg-white/[0.06] px-2 py-0.5 text-2xs text-content hover:text-mint-400">
                  {f.asset.symbol}
                </Link>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <Badge>{notifications.data?.length ?? 0}</Badge>
        </CardHeader>
        <CardBody className="space-y-2 pt-2">
          {(notifications.data ?? []).length === 0 && <p className="text-xs text-muted">No notifications yet.</p>}
          {(notifications.data ?? []).map((n) => (
            <div key={n.id} className="flex items-start justify-between gap-3 border-b border-edge/60 pb-2 last:border-0">
              <div>
                <p className="text-xs font-medium text-content">{n.title}</p>
                {n.body && <p className="text-2xs text-muted">{n.body}</p>}
              </div>
              <span className="shrink-0 text-2xs text-muted">{formatDateTime(n.createdAt)}</span>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

function ResendVerification() {
  return (
    <Button
      variant="secondary"
      size="sm"
      className="mt-2"
      onClick={() => apiFetch('/auth/resend-verification', { method: 'POST', body: JSON.stringify({}) }).catch(() => undefined)}
    >
      Resend verification email
    </Button>
  );
}
