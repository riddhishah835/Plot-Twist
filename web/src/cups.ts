import type { CupSize } from '@plot-twist/shared';

export const CUPS: Record<CupSize, { title: string; detail: string }> = {
  3: { title: 'Short cup', detail: 'A quick one before dinner' },
  5: { title: 'Medium cup', detail: 'The usual' },
  8: { title: 'Long cup', detail: 'Clear the evening' },
};
