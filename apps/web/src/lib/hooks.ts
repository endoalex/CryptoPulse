'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { Paginated, Ticker } from './types';

export function useCoins(params: { page?: number; limit?: number; search?: string; sort?: string; order?: string; quote?: string }) {
  const qs = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '' && v !== null)
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return useQuery({
    queryKey: ['coins', qs],
    queryFn: () => apiFetch<Paginated<Ticker>>(`/web/coins?${qs}`),
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
}

export function useOverview() {
  return useQuery({
    queryKey: ['overview'],
    queryFn: () => apiFetch<Record<string, unknown>>('/web/overview'),
    refetchInterval: 20_000,
  });
}

export function useSession() {
  return useQuery({
    queryKey: ['session'],
    queryFn: () => apiFetch<{ user: { id: string; email: string; displayName: string | null; roles: string[]; isDeveloper: boolean } }>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

export function useApiKeys() {
  return useQuery({
    queryKey: ['api-keys'],
    queryFn: () =>
      apiFetch<
        Array<{
          id: string;
          name: string;
          prefix: string;
          maskedKey: string;
          status: string;
          lastUsedAt: string | null;
          createdAt: string;
          requestsThisMonth: number;
          errorsThisMonth: number;
        }>
      >('/developer/api-keys'),
  });
}

export function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; mode?: 'live' | 'test' }) =>
      apiFetch<{ id: string; key: string; prefix: string; name: string }>('/developer/api-keys', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

export function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ ok: boolean }>(`/developer/api-keys/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

export function useUsage(apiKeyId?: string) {
  return useQuery({
    queryKey: ['usage', apiKeyId],
    queryFn: () =>
      apiFetch<{
        periodStart: string;
        periodEnd: string;
        billableRequests: number;
        totalRequests: number;
        errors: number;
        byDay: Array<{ day: string; requests: number; errors: number }>;
      }>(`/developer/usage${apiKeyId ? `?apiKeyId=${apiKeyId}` : ''}`),
  });
}

export function usePlans() {
  return useQuery({
    queryKey: ['plans'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          slug: string;
          name: string;
          tier: string;
          description: string;
          priceMonthly: string;
          priceYearly: string;
          currency: string;
          monthlyQuota: number;
          rateLimitPerMinute: number;
          maxApiKeys: number;
          historicalDays: number;
          allowWebsocket: boolean;
          features: Record<string, unknown>;
        }>;
      }>('/plans'),
  });
}
