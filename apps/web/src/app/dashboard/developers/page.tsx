'use client';

import { useState } from 'react';
import { Copy, Loader2, Plus, Trash2 } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { useApiKeys, useCreateApiKey, useRevokeApiKey, useUsage } from '@/lib/hooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';

export default function DeveloperDashboardPage() {
  const keys = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const usage = useUsage();
  const { push } = useToast();

  const [name, setName] = useState('');
  const [created, setCreated] = useState<{ key: string; name: string } | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<{ id: string; name: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    try {
      const res = await create.mutateAsync({ name: name.trim() });
      setCreated({ key: res.key, name: res.name });
      setName('');
      push({ title: 'API key created', description: 'Copy it now — it is shown once.', tone: 'success' });
    } catch (err) {
      push({ title: 'Could not create key', description: (err as Error).message, tone: 'error' });
    }
  };

  const doRevoke = async () => {
    if (!confirmRevoke) return;
    try {
      await revoke.mutateAsync(confirmRevoke.id);
      push({ title: 'Key revoked', tone: 'success' });
    } catch (err) {
      push({ title: 'Revoke failed', description: (err as Error).message, tone: 'error' });
    } finally {
      setConfirmRevoke(null);
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-content">API keys</h1>
        <p className="text-xs text-muted">
          Keys are stored as SHA-256 hashes with a server pepper. The full secret is displayed exactly once.
        </p>
      </header>

      {usage.data && (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            { label: 'Billable requests', value: usage.data.billableRequests.toLocaleString('en-US') },
            { label: 'Total requests', value: usage.data.totalRequests.toLocaleString('en-US') },
            { label: 'Errors', value: usage.data.errors.toLocaleString('en-US') },
            { label: 'Period ends', value: formatDateTime(usage.data.periodEnd) },
          ].map((stat) => (
            <div key={stat.label} className="panel-alt px-4 py-3">
              <p className="text-2xs uppercase tracking-wide text-muted">{stat.label}</p>
              <p className="mt-0.5 tnum text-sm font-medium text-content">{stat.value}</p>
            </div>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Create a key</CardTitle>
          <Badge tone="info">live</Badge>
        </CardHeader>
        <CardBody className="pt-2">
          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Key label, e.g. production-bot"
              aria-label="Key name"
              maxLength={60}
            />
            <Button type="submit" disabled={create.isPending || name.trim().length < 2}>
              {create.isPending ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              Generate key
            </Button>
          </form>
          <p className="mt-2 text-2xs text-muted">
            Keys per plan are enforced server-side. Upgrade your plan to create more keys.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your keys</CardTitle>
          <Badge>{keys.data?.length ?? 0}</Badge>
        </CardHeader>
        {keys.isLoading && (
          <CardBody className="space-y-2">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </CardBody>
        )}
        {!keys.isLoading && (keys.data ?? []).length === 0 && (
          <CardBody className="text-xs text-muted">No API keys yet. Generate one above to start calling /api/v1.</CardBody>
        )}
        {!keys.isLoading && (keys.data ?? []).length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="border-b border-edge text-2xs uppercase tracking-wide text-muted">
                  <th className="px-5 py-2 text-left font-medium">Name</th>
                  <th className="px-3 py-2 text-left font-medium">Key</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Requests (month)</th>
                  <th className="px-3 py-2 text-right font-medium">Last used</th>
                  <th className="px-5 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(keys.data ?? []).map((key) => (
                  <tr key={key.id} className="border-b border-edge/60">
                    <td className="px-5 py-2.5 text-content">{key.name}</td>
                    <td className="px-3 py-2.5 font-mono text-2xs text-muted">{key.maskedKey}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={key.status === 'ACTIVE' ? 'up' : 'neutral'}>{key.status}</Badge>
                    </td>
                    <td className="tnum px-3 py-2.5 text-right text-content">{key.requestsThisMonth.toLocaleString('en-US')}</td>
                    <td className="px-3 py-2.5 text-right text-2xs text-muted">{key.lastUsedAt ? formatDateTime(key.lastUsedAt) : 'never'}</td>
                    <td className="px-5 py-2.5 text-right">
                      {key.status === 'ACTIVE' && (
                        <Button variant="danger" size="sm" onClick={() => setConfirmRevoke({ id: key.id, name: key.name })}>
                          <Trash2 size={12} /> Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={Boolean(created)}
        onClose={() => setCreated(null)}
        title="Your new API key"
        description="This secret is shown once and cannot be recovered."
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-edge bg-white/[0.04] px-3 py-2">
            <code className="flex-1 break-all font-mono text-2xs text-content">{created?.key}</code>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(created?.key ?? '');
                push({ title: 'Copied to clipboard', tone: 'success' });
              }}
            >
              <Copy size={12} /> Copy
            </Button>
          </div>
          <p className="text-2xs text-muted">
            Send it as <code className="rounded bg-white/[0.06] px-1">X-API-Key: {created?.key.slice(0, 16)}…</code>
          </p>
          <Button className="w-full" onClick={() => setCreated(null)}>
            I have stored it
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(confirmRevoke)}
        onClose={() => setConfirmRevoke(null)}
        title={`Revoke “${confirmRevoke?.name}”?`}
        description="Requests using this key will immediately fail with API_KEY_REVOKED. This cannot be undone."
      >
        <div className="flex gap-2">
          <Button variant="danger" className="flex-1" onClick={doRevoke} disabled={revoke.isPending}>
            {revoke.isPending ? 'Revoking…' : 'Revoke key'}
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => setConfirmRevoke(null)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
