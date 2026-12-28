import { PARTY_IDS, type CupOptions, type Menu } from '@plot-twist/shared';

/** Where the game lives online. Empty in the browser, set when building the Android app. */
export const SITE = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, '') || location.origin;

export const roomLink = (code: string) => `${SITE}/j/${code}`;
export const screenLink = (code: string) => `${SITE}/tv/${code}`;
export const liveUrl = (code: string) => `${SITE.replace(/^http/, 'ws')}/api/rooms/${code}/live`;

/** Used until the real menu arrives, or if it never does. */
export const USUAL_MENU: Menu = { cups: { short: 3, medium: 5, long: 8 }, games: PARTY_IDS, themes: [] };

export async function fetchMenu(): Promise<Menu> {
  const response = await fetch(`${SITE}/api/menu`);
  if (!response.ok) throw new Error('no menu');
  return (await response.json()) as Menu;
}

export type CreateProblem = 'slow-down' | 'busy' | 'offline';
export type NewRoom = { code: string; token: string };

/** With an admin's session, the room uses the unpublished draft. */
export async function createRoom(options: Partial<CupOptions>, session?: string): Promise<NewRoom | { problem: CreateProblem }> {
  try {
    const response = await fetch(`${SITE}/api/rooms`, {
      method: 'POST', body: JSON.stringify({ options, draft: session !== undefined }),
      headers: session === undefined ? {} : { Authorization: `Bearer ${session}` },
    });
    if (response.ok) return (await response.json()) as NewRoom;
    return { problem: response.status === 429 ? 'slow-down' : 'busy' };
  } catch {
    return { problem: 'offline' };
  }
}
