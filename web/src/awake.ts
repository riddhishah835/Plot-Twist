import { useEffect } from 'react';

/** Stops the screen from locking in the middle of a game. */
export function useAwake(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      // Refused on low battery, which is fine.
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (over) void next?.release();
      else lock = next;
    };
    void ask();
    // The lock ends whenever the page is hidden.
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}
