import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marks a route as reachable without a user session (API-key auth may still apply). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
