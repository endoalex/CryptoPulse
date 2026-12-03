'use client';

import { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/client';
import { usePlans } from '@/lib/hooks';
import { useToast } from './ui/toast';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Skeleton } from './ui/skeleton';

export function PlanCards() {
  const { data, isLoading } = usePlans();
  const { push } = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');

  const checkout = async (slug: string) => {
    setPending(slug);
    try {
      const res = await apiFetch<{ url: string }>('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: slug, interval }),
      });
      if (res.url) window.location.href = res.url;
    } catch (err) {
      const e = err as ApiError;
      if (e.status === 401) {
        push({ title: 'Sign in required', description: 'Create an account or sign in to subscribe.', tone: 'error' });
      } else {
        push({ title: 'Checkout unavailable', description: e.message, tone: 'error' });
      }
    } finally {
      setPending(null);
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="panel p-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-4 h-8 w-20" />
            <Skeleton className="mt-4 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-2xs uppercase tracking-wide text-muted">Billing period</span>
        <div className="flex gap-1 rounded-lg border border-edge p-0.5">
          {(['monthly', 'yearly'] as const).map((i) => (
            <button
              key={i}
              onClick={() => setInterval(i)}
              className={`rounded-md px-2.5 py-1 text-2xs font-medium capitalize ${
                interval === i ? 'bg-mint-500/15 text-mint-400' : 'text-muted hover:text-content'
              }`}
              aria-pressed={interval === i}
            >
              {i}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(data?.data ?? []).map((plan) => {
          const price = interval === 'yearly' ? plan.priceYearly : plan.priceMonthly;
          const highlight = plan.slug === 'pro';
          return (
            <div
              key={plan.slug}
              className={`panel relative flex flex-col p-5 ${highlight ? 'ring-1 ring-mint-500/40' : ''}`}
            >
              {highlight && (
                <span className="absolute -top-2 left-5 rounded-md bg-mint-500 px-2 py-0.5 text-2xs font-semibold text-ink-950">
                  Most popular
                </span>
              )}
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-content">{plan.name}</h2>
                <Badge tone={plan.slug === 'free' ? 'neutral' : 'info'}>{plan.tier}</Badge>
              </div>
              <p className="mt-3 tnum text-2xl font-semibold text-content">
                {Number(price) === 0 ? 'Free' : `$${Number(price).toLocaleString('en-US')}`}
                {Number(price) > 0 && (
                  <span className="text-xs font-normal text-muted">/{interval === 'yearly' ? 'yr' : 'mo'}</span>
                )}
              </p>
              <p className="mt-1.5 min-h-[32px] text-2xs leading-relaxed text-muted">{plan.description}</p>

              <dl className="mt-3 space-y-1.5 border-t border-edge pt-3 text-2xs">
                <div className="flex justify-between">
                  <dt className="text-muted">Monthly requests</dt>
                  <dd className="tnum text-content">{plan.monthlyQuota.toLocaleString('en-US')}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Rate limit</dt>
                  <dd className="tnum text-content">{plan.rateLimitPerMinute}/min</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">History</dt>
                  <dd className="tnum text-content">{plan.historicalDays} days</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">API keys</dt>
                  <dd className="tnum text-content">{plan.maxApiKeys}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">WebSocket</dt>
                  <dd className="text-content">{plan.allowWebsocket ? 'Yes' : 'No'}</dd>
                </div>
              </dl>

              <ul className="mt-3 space-y-1.5 text-2xs text-muted">
                {Object.values(plan.features ?? {}).slice(0, 3).map((feature, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <Check size={12} className="mt-0.5 shrink-0 text-mint-400" />
                    <span>{String(feature)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-4">
                {plan.tier === 'ENTERPRISE' ? (
                  <Button variant="secondary" className="w-full" disabled>
                    Contact sales
                  </Button>
                ) : plan.slug === 'free' ? (
                  <Button variant="outline" className="w-full" disabled>
                    Included by default
                  </Button>
                ) : (
                  <Button className="w-full" onClick={() => checkout(plan.slug)} disabled={pending === plan.slug}>
                    {pending === plan.slug ? <Loader2 size={14} className="animate-spin" /> : null}
                    Choose {plan.name}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
