'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/client';
import { AuthCard } from '@/components/auth-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function ResetForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<'idle' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      setStatus('done');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return <p className="text-xs text-danger">This link is missing its reset token.</p>;
  }

  if (status === 'done') {
    return (
      <div className="space-y-3">
        <p className="rounded-lg border border-mint-500/30 bg-mint-500/10 px-3 py-2 text-xs text-mint-400">
          Password updated. All existing sessions were revoked.
        </p>
        <Link href="/login">
          <Button className="w-full">Sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <Input
        type="password"
        required
        minLength={10}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="New password"
        aria-label="New password"
      />
      <p className="text-2xs text-muted">At least 10 characters with upper case, lower case and a digit.</p>
      {error && <p className="text-2xs text-danger">{error}</p>}
      <Button type="submit" className="w-full" disabled={loading}>
        {loading ? 'Updating…' : 'Set new password'}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password">
      <Suspense fallback={<p className="text-xs text-muted">Loading…</p>}>
        <ResetForm />
      </Suspense>
    </AuthCard>
  );
}
