import type { Content, Theme } from '@plot-twist/shared';
import cricket from '../../themes/cricket.json';
import houseParty from '../../themes/house-party.json';
import newYear from '../../themes/new-year.json';
import rules from '../../themes/rules.json';

/** What the game ships with, until something is published from the admin panel. */
export const DEFAULTS = { ...rules, themes: [houseParty, newYear, cricket] as Theme[] } as Content;

/** Content saved by an older version of the game lacks anything added since. New games arrive switched off. */
export function upToDate(saved: Content): Content {
  const { settings } = DEFAULTS;
  const off = Object.fromEntries(Object.keys(settings.games).map((id) => [id, false])) as Content['settings']['games'];
  return {
    ...DEFAULTS,
    ...saved,
    settings: {
      ...settings,
      ...saved.settings,
      games: { ...off, ...saved.settings.games },
      seconds: { ...settings.seconds, ...saved.settings.seconds },
      attacks: { ...settings.attacks, ...saved.settings.attacks },
      heist: { ...settings.heist, ...saved.settings.heist },
    },
  };
}
