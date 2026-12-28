import type { Content } from '@plot-twist/shared';

export interface StudioView {
  draft: Content;
  problems: string[];
  changed: boolean;
  live: number;
  versions: { version: number; at: number }[];
}
export interface Usage {
  requests: number;
  limit: number;
  share: number;
  rooms: number;
}

/** Kept only until the tab closes. */
const KEY = 'admin-session';
export const session = {
  get: () => sessionStorage.getItem(KEY),
  set: (token: string) => sessionStorage.setItem(KEY, token),
  end: () => sessionStorage.removeItem(KEY),
};

export class ApiError extends Error {}

/** Asks the admin side of the server. A body that isn't a file is sent as JSON. */
export async function ask<T>(action: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/admin/${action}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${session.get() ?? ''}` },
    body: body === undefined || body instanceof ArrayBuffer ? body : JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new ApiError(result.error ?? 'broken');
  return result;
}
