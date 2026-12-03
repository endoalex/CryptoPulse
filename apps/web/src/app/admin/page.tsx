'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '@/lib/client';
import { formatDateTime, timeAgo } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';

interface Overview {
  users: number;
  activeSubscriptions: number;
  activeApiKeys: number;
  requestsThisMonth: number;
  errorsThisMonth: number;
  revenueAllTime: string;
  provider: { status: string; restOk: boolean; wsConnected: boolean; latencyMs: number | null; dataFresh: boolean; dataAgeMs: number | null };
  queues: Record<string, { waiting?: number; active?: number; failed?: number; completed?: number }>;
  systemHealth: {
    database: { ok: boolean; latencyMs: number };
    redis: { ok: boolean; latencyMs: number; fallbackActive: boolean };
    dataAgeMs: number | null;
    failedRuns24h: number;
    memory: { rssMb: number; heapUsedMb: number };
    uptimeSeconds: number;
  };
}

export default function AdminPage() {
  const { push } = useToast();
  const [search, setSearch] = useState('');

  const overview = useQuery({ queryKey: ['admin-overview'], queryFn: () => apiFetch<Overview>('/admin/overview'), refetchInterval: 30_000 });
  const users = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; email: string; displayName: string | null; status: string; emailVerified: boolean; createdAt: string; roles: Array<{ role: { name: string } }> }> }>(
        `/admin/users?search=${encodeURIComponent(search)}&limit=25`,
      ),
  });
  const infra = useQuery({
    queryKey: ['admin-infra'],
    queryFn: () =>
      apiFetch<{
        collectionRuns: Array<{ id: string; jobName: string; status: string; itemsProcessed: number; durationMs: number | null; startedAt: string; error: string | null }>;
        providerHealth: Array<{ id: string; status: string; latencyMs: number | null; checkedAt: string }>;
      }>('/admin/infrastructure'),
    refetchInterval: 30_000,
  });
  const audit = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => apiFetch<Array<{ id: string; action: string; target: string | null; createdAt: string; actor: { email: string } | null }>>('/admin/audit-logs?limit=25'),
  });

  if (overview.isError) {
    return (
      <div className="panel p-6">
        <p className="text-sm font-medium text-content">Administrator access required</p>
        <p className="mt-1 text-xs text-muted">
          {(overview.error as ApiError)?.message ?? 'Your account does not have the ADMIN or SUPERADMIN role.'}
        </p>
      </div>
    );
  }

  const setStatus = async (id: string, status: 'ACTIVE' | 'SUSPENDED') => {
    try {
      await apiFetch(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      push({ title: `User ${status.toLowerCase()}`, tone: 'success' });
      users.refetch();
    } catch (err) {
      push({ title: 'Action failed', description: (err as ApiError).message, tone: 'error' });
    }
  };

  const runJob = async (job: string) => {
    try {
      await apiFetch('/admin/jobs/run', { method: 'POST', body: JSON.stringify({ job }) });
      push({ title: 'Job queued', description: job, tone: 'success' });
    } catch (err) {
      push({ title: 'Could not queue job', description: (err as ApiError).message, tone: 'error' });
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-content">Administration</h1>
          <p className="text-xs text-muted">Platform, market-data and infrastructure controls.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => runJob('sync-tickers')}>
            Sync tickers
          </Button>
          <Button variant="secondary" size="sm" onClick={() => runJob('sync-exchange-info')}>
            Sync exchange info
          </Button>
          <Button variant="secondary" size="sm" onClick={() => runJob('compute-trending')}>
            Recompute trending
          </Button>
        </div>
      </header>

      {overview.isLoading && <Skeleton className="h-28 w-full" />}

      {overview.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Users', value: overview.data.users },
              { label: 'Active subs', value: overview.data.activeSubscriptions },
              { label: 'Active keys', value: overview.data.activeApiKeys },
              { label: 'Requests (mo)', value: overview.data.requestsThisMonth },
              { label: 'Errors (mo)', value: overview.data.errorsThisMonth },
              { label: 'Revenue', value: `$${overview.data.revenueAllTime}` },
            ].map((stat) => (
              <div key={stat.label} className="panel-alt px-4 py-3">
                <p className="text-2xs uppercase tracking-wide text-muted">{stat.label}</p>
                <p className="mt-0.5 tnum text-sm font-medium text-content">{stat.value.toLocaleString?.('en-US') ?? stat.value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Market data provider</CardTitle>
                <Badge tone={overview.data.provider.status === 'HEALTHY' ? 'up' : overview.data.provider.status === 'DEGRADED' ? 'warn' : 'down'}>
                  {overview.data.provider.status}
                </Badge>
              </CardHeader>
              <CardBody className="space-y-1.5 pt-2 text-xs text-muted">
                <p>REST reachable: <span className="text-content">{overview.data.provider.restOk ? 'yes' : 'no'}</span></p>
                <p>WebSocket: <span className="text-content">{overview.data.provider.wsConnected ? 'connected' : 'disconnected'}</span></p>
                <p>Latency: <span className="tnum text-content">{overview.data.provider.latencyMs ?? '—'} ms</span></p>
                <p>
                  Data freshness:{' '}
                  <span className={overview.data.provider.dataFresh ? 'text-mint-400' : 'text-danger'}>
                    {overview.data.provider.dataFresh ? 'fresh' : 'stale'}
                  </span>{' '}
                  ({overview.data.provider.dataAgeMs ? timeAgo(new Date(Date.now() - overview.data.provider.dataAgeMs).toISOString()) : '—'})
                </p>
                <p>Failed collection runs (24h): <span className="text-content">{overview.data.systemHealth.failedRuns24h}</span></p>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Infrastructure</CardTitle>
                <Badge tone={overview.data.systemHealth.database.ok ? 'up' : 'down'}>live</Badge>
              </CardHeader>
              <CardBody className="space-y-1.5 pt-2 text-xs text-muted">
                <p>PostgreSQL: <span className="text-content">{overview.data.systemHealth.database.ok ? `ok (${overview.data.systemHealth.database.latencyMs}ms)` : 'down'}</span></p>
                <p>
                  Redis: <span className="text-content">{overview.data.systemHealth.redis.ok ? `ok (${overview.data.systemHealth.redis.latencyMs}ms)` : 'down'}</span>
                  {overview.data.systemHealth.redis.fallbackActive && <span className="ml-1 text-warn">(in-process fallback)</span>}
                </p>
                <p>Memory: <span className="tnum text-content">{overview.data.systemHealth.memory.rssMb} MB RSS</span></p>
                <p>Uptime: <span className="tnum text-content">{Math.round(overview.data.systemHealth.uptimeSeconds / 60)} min</span></p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Object.entries(overview.data.queues).map(([name, counts]) => (
                    <span key={name} className="rounded-md border border-edge px-2 py-0.5 text-2xs text-muted">
                      {name}: {counts.waiting ?? 0}w / {counts.active ?? 0}a / {counts.failed ?? 0}f
                    </span>
                  ))}
                </div>
              </CardBody>
            </Card>
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search email or name"
            className="h-8 w-56 text-xs"
            aria-label="Search users"
          />
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                <th className="px-5 py-2 text-left font-medium">Email</th>
                <th className="px-3 py-2 text-left font-medium">Roles</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2 text-left font-medium">Created</th>
                <th className="px-5 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(users.data?.data ?? []).map((u) => (
                <tr key={u.id} className="border-b border-edge/60">
                  <td className="px-5 py-2 text-content">{u.email}</td>
                  <td className="px-3 py-2 text-muted">{u.roles.map((r) => r.role.name).join(', ')}</td>
                  <td className="px-3 py-2">
                    <Badge tone={u.status === 'ACTIVE' ? 'up' : u.status === 'SUSPENDED' ? 'down' : 'warn'}>{u.status}</Badge>
                  </td>
                  <td className="px-3 py-2 text-2xs text-muted">{formatDateTime(u.createdAt)}</td>
                  <td className="px-5 py-2 text-right">
                    {u.status === 'SUSPENDED' ? (
                      <Button size="sm" variant="secondary" onClick={() => setStatus(u.id, 'ACTIVE')}>
                        Reinstate
                      </Button>
                    ) : (
                      <Button size="sm" variant="danger" onClick={() => setStatus(u.id, 'SUSPENDED')}>
                        Suspend
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent collection runs</CardTitle>
            <Badge>{infra.data?.collectionRuns.length ?? 0}</Badge>
          </CardHeader>
          <CardBody className="space-y-1.5 pt-2 text-xs">
            {(infra.data?.collectionRuns ?? []).map((run) => (
              <div key={run.id} className="flex items-center justify-between border-b border-edge/60 pb-1.5">
                <div>
                  <p className="text-content">{run.jobName}</p>
                  <p className="text-2xs text-muted">
                    {run.itemsProcessed} items · {run.durationMs ?? 0}ms · {formatDateTime(run.startedAt)}
                  </p>
                </div>
                <Badge tone={run.status === 'SUCCESS' ? 'up' : run.status === 'FAILED' ? 'down' : 'warn'}>{run.status}</Badge>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audit log</CardTitle>
            <Badge>latest 25</Badge>
          </CardHeader>
          <CardBody className="space-y-1.5 pt-2 text-xs">
            {(audit.data ?? []).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between border-b border-edge/60 pb-1.5">
                <div>
                  <p className="font-mono text-2xs text-content">{entry.action}</p>
                  <p className="text-2xs text-muted">{entry.actor?.email ?? 'system'}</p>
                </div>
                <span className="text-2xs text-muted">{formatDateTime(entry.createdAt)}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
