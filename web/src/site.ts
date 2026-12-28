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

/** The version of the Android app this is, or undefined in a browser. */
const APP_VERSION = import.meta.env.VITE_APP_VERSION as string | undefined;
export const inApp = APP_VERSION !== undefined;

/** Where to get the Android app, if this phone could use it and doesn't have the newest one. */
export async function newerApp(): Promise<string | null> {
  if (!inApp && !/Android/.test(navigator.userAgent)) return null;
  const response = await fetch('https://api.github.com/repos/riddhishah835/Plot-Twist/releases/latest');
  if (!response.ok) return null;
  const release = (await response.json()) as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
  if (release.tag_name === APP_VERSION) return null;
  return release.assets.find((a) => a.name.endsWith('.apk'))?.browser_download_url ?? null;
}
