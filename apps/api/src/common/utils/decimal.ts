import { Prisma } from '@prisma/client';
import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Convert a provider string/number into a Prisma Decimal without float rounding. */
export function toDecimal(value: string | number | null | undefined): Prisma.Decimal | null {
  if (value === null || value === undefined || value === '') return null;
  const str = typeof value === 'number' ? value.toString() : value;
  if (!/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(str.trim())) return null;
  try {
    return new Prisma.Decimal(str.trim());
  } catch {
    return null;
  }
}

/** Serialize a Decimal for JSON responses as a string, preserving exact precision. */
export function decToString(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.toString();
}

export function decToNumber(value: Prisma.Decimal | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value.toString());
}

/** Percentage change computed with decimal arithmetic (never floats). */
export function percentChange(from: string, to: string): string | null {
  try {
    const a = new Decimal(from);
    if (a.isZero()) return null;
    return new Decimal(to).minus(a).dividedBy(a).times(100).toFixed(8);
  } catch {
    return null;
  }
}

export function sumDecimal(values: string[]): string {
  return values.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0)).toString();
}
