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
  displayName: z.string().max(80).optional(),
  email: z.string().email('Enter a valid email address'),
  password: z
    .string()
    .min(10, 'At least 10 characters')
    .regex(/[a-z]/, 'Include a lower case letter')
    .regex(/[A-Z]/, 'Include an upper case letter')
    .regex(/\d/, 'Include a number'),
  isDeveloper: z.boolean().optional(),
});

type FormValues = z.infer<typeof schema>;

export default function RegisterPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { isDeveloper: true } });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(values) });
      router.push('/dashboard/developers');
      router.refresh();
    } catch (err) {
      setServerError((err as ApiError).message);
    }
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="Free plan includes 1,000 API requests per month, 10 requests/minute and 7 days of history."
      footer={
        <>
          Already registered?{' '}
          <Link href="/login" className="text-mint-400 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <div>
          <label htmlFor="displayName" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
            Display name
          </label>
          <Input id="displayName" placeholder="Optional" {...register('displayName')} />
        </div>
        <div>
          <label htmlFor="email" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
            Email
          </label>
          <Input id="email" type="email" autoComplete="email" {...register('email')} />
          <FieldError message={errors.email?.message} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-2xs font-medium uppercase tracking-wide text-muted">
            Password
          </label>
          <Input id="password" type="password" autoComplete="new-password" {...register('password')} />
          <FieldError message={errors.password?.message} />
        </div>
        <label className="flex items-start gap-2 text-2xs text-muted">
          <input type="checkbox" className="mt-0.5" {...register('isDeveloper')} />
          <span>I need API access (adds the developer role and unlocks API key management).</span>
        </label>
        {serverError && (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-2xs text-danger">
            {serverError}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
        <p className="text-2xs leading-relaxed text-muted">
          A verification email is sent. When SMTP is not configured on this deployment, the verification link is written
          to the API log instead of being delivered.
        </p>
      </form>
    </AuthCard>
  );
}
