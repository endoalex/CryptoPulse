'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

interface Subscription {
  id: string;
  status: string;
  provider: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  plan: { slug: string; name: string; priceMonthly: string; monthlyQuota: number; rateLimitPerMinute: number };
}

export default function BillingPage() {
  const { push } = useToast();
  const subscription = useQuery({
    queryKey: ['subscription'],
    queryFn: () => apiFetch<Subscription | null>('/billing/subscription'),
  });
  const invoices = useQuery({
    queryKey: ['invoices'],
    queryFn: () => apiFetch<Array<{ id: string; number: string; amount: string; currency: string; status: string; issuedAt: string }>>('/billing/invoices'),
  });
  const payments = useQuery({
    queryKey: ['payments'],
    queryFn: () => apiFetch<Array<{ id: string; amount: string; currency: string; status: string; createdAt: string }>>('/billing/payments'),
  });
  const status = useQuery({
    queryKey: ['billing-status'],
    queryFn: () => apiFetch<{ enabled: boolean; message: string }>('/billing/status'),
  });

  const act = async (path: 'cancel' | 'resume') => {
    try {
      await apiFetch(`/billing/${path}`, { method: 'POST', body: JSON.stringify({}) });
      push({ title: path === 'cancel' ? 'Subscription will end at period end' : 'Subscription resumed', tone: 'success' });
      subscription.refetch();
    } catch (err) {
      push({ title: 'Action failed', description: (err as ApiError).message, tone: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight text-content">Billing</h1>
        <p className="text-xs text-muted">Subscription state is verified from provider webhooks, never from the browser.</p>
      </header>

      {status.data && !status.data.enabled && (
        <div className="rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-xs text-warn">{status.data.message}</div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
          <Badge tone={subscription.data ? 'up' : 'neutral'}>{subscription.data?.plan.name ?? 'Free'}</Badge>
        </CardHeader>
        <CardBody className="space-y-2 pt-2 text-xs text-muted">
          {subscription.data ? (
            <>
              <p>Status: <span className="text-content">{subscription.data.status}</span></p>
              <p>Provider: <span className="text-content">{subscription.data.provider}</span></p>
              <p>Period end: <span className="text-content">{formatDateTime(subscription.data.currentPeriodEnd)}</span></p>
              <p>Quota: <span className="tnum text-content">{subscription.data.plan.monthlyQuota.toLocaleString('en-US')}</span> requests/month</p>
              <p>Rate limit: <span className="tnum text-content">{subscription.data.plan.rateLimitPerMinute}</span>/min</p>
              <div className="flex gap-2 pt-2">
                {subscription.data.cancelAtPeriodEnd ? (
                  <Button variant="secondary" size="sm" onClick={() => act('resume')}>
                    Resume subscription
                  </Button>
                ) : (
                  <Button variant="danger" size="sm" onClick={() => act('cancel')}>
                    Cancel at period end
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <p>You are on the Free plan. Upgrade to raise quotas, unlock history depth and WebSocket access.</p>
              <a href="/pricing">
                <Button size="sm" className="mt-2">
                  View plans
                </Button>
              </a>
            </>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Invoices</CardTitle>
            <Badge>{invoices.data?.length ?? 0}</Badge>
          </CardHeader>
          <CardBody className="space-y-1.5 pt-2 text-xs">
            {(invoices.data ?? []).length === 0 && <p className="text-muted">No invoices yet.</p>}
            {(invoices.data ?? []).map((invoice) => (
              <div key={invoice.id} className="flex justify-between border-b border-edge/60 pb-1.5">
                <span className="text-content">{invoice.number}</span>
                <span className="tnum text-muted">
                  {invoice.amount} {invoice.currency} · {invoice.status}
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Payments</CardTitle>
            <Badge>{payments.data?.length ?? 0}</Badge>
          </CardHeader>
          <CardBody className="space-y-1.5 pt-2 text-xs">
            {(payments.data ?? []).length === 0 && <p className="text-muted">No payments yet.</p>}
            {(payments.data ?? []).map((payment) => (
              <div key={payment.id} className="flex justify-between border-b border-edge/60 pb-1.5">
                <span className="tnum text-content">
                  {payment.amount} {payment.currency}
                </span>
                <span className="text-muted">
                  {payment.status} · {formatDateTime(payment.createdAt)}
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
