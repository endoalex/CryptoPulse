import type { Metadata } from 'next';
import { PlanCards } from '@/components/plan-cards';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'API pricing',
  description: 'CryptoPulse API plans, quotas, rate limits and historical data allowances.',
};

export default function PricingPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-content">API plans</h1>
          <Badge tone="info">pricing stored in PostgreSQL</Badge>
        </div>
        <p className="max-w-3xl text-sm text-muted">
          Quotas, rate limits and history allowances are configuration, not code. Plan rows are editable by an
          administrator without a deployment. Checkout is handled by Stripe where it is legally available; subscription
          state is always verified server-side from provider webhooks.
        </p>
      </header>

      <PlanCards />

      <section className="panel p-5 text-xs leading-relaxed text-muted">
        <p className="font-medium text-content">Billing notes</p>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          <li>Only successful requests count toward your monthly quota; 4xx and 5xx responses are logged but not billed.</li>
          <li>Enterprise plans are negotiated individually; quotas are provisioned per contract.</li>
          <li>Failed payments move the subscription to past-due and keep the previous plan until the period ends.</li>
          <li>Market data remains Binance Spot data and is subject to Binance redistribution terms.</li>
        </ul>
      </section>
    </div>
  );
}
