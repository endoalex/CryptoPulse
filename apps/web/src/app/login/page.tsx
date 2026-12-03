'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useState } from 'react';
import { apiFetch, ApiError } from '@/lib/client';
import { AuthCard, FieldError } from '@/components/auth-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(values) });
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setServerError((err as ApiError).message);
    }
  };

  return (
    <AuthCard
      title="Sign in"
      subtitle="Access your dashboard, API keys and usage."
      footer={
        <>
          No account?{' '}
          <Link href="/register" className="text-mint-400 hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <div>
          <label htmlFor="email" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
            Email
          </label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" {...register('email')} />
          <FieldError message={errors.email?.message} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
            Password
          </label>
          <Input id="password" type="password" autoComplete="current-password" {...register('password')} />
          <FieldError message={errors.password?.message} />
        </div>
        {serverError && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-2xs text-danger">
            {serverError}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
        <div className="flex items-center justify-between text-2xs text-muted">
          <Link href="/forgot-password" className="hover:text-content">
            Forgot password?
          </Link>
          <a href="/api/auth/google" className="hover:text-content">
            Continue with Google
          </a>
        </div>
      </form>
    </AuthCard>
  );
}
