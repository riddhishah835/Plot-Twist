/** Where the game lives online. Empty in the browser, set when building the Android app. */
const SITE = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, '') || location.origin;

export const roomLink = (code: string) => `${SITE}/j/${code}`;
export const liveUrl = (code: string) => `${SITE.replace(/^http/, 'ws')}/api/rooms/${code}/live`;

export type CreateProblem = 'slow-down' | 'busy' | 'offline';

export async function createRoom(cup: number): Promise<{ code: string; token: string } | { problem: CreateProblem }> {
  try {
    const response = await fetch(`${SITE}/api/rooms`, { method: 'POST', body: JSON.stringify({ cup }) });
    if (response.ok) return (await response.json()) as { code: string; token: string };
    return { problem: response.status === 429 ? 'slow-down' : 'busy' };
  } catch {
    return { problem: 'offline' };
  }
}
