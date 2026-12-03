'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/client';
import { AuthCard } from '@/components/auth-card';
import { Button } from '@/components/ui/button';

function Verify() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setState('error');
      setMessage('This link is missing its verification token.');
      return;
    }
    apiFetch('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) })
      .then(() => setState('ok'))
      .catch((err) => {
        setState('error');
        setMessage((err as ApiError).message);
      });
  }, [token]);

  return (
    <AuthCard title="Email verification">
      {state === 'loading' && <p className="text-xs text-muted">Verifying…</p>}
      {state === 'ok' && (
        <div className="space-y-3">
          <p className="rounded-lg border border-mint-500/30 bg-mint-500/10 px-3 py-2 text-xs text-mint-400">
            Email verified. Your account is active.
          </p>
          <Link href="/dashboard">
            <Button className="w-full">Go to dashboard</Button>
          </Link>
        </div>
      )}
      {state === 'error' && (
        <div className="space-y-3">
          <p className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{message}</p>
          <Link href="/dashboard">
            <Button variant="secondary" className="w-full">
              Request a new link from your dashboard
            </Button>
          </Link>
        </div>
      )}
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}
