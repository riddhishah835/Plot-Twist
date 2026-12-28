import { CUP_LENGTHS, PARTY_GAMES, type CupLength, type CupOptions, type Menu } from '@plot-twist/shared';

export const CUPS: Record<CupLength, { title: string; detail: string }> = {
  short: { title: 'Short cup', detail: 'A quick one before dinner' },
  medium: { title: 'Medium cup', detail: 'The usual' },
  long: { title: 'Long cup', detail: 'Clear the evening' },
};

interface Props {
  menu: Menu;
  value: CupOptions;
  onChange(change: Partial<CupOptions>): void;
}

export function CupChoices({ menu, value, onChange }: Props) {
  const theme = menu.themes.find((t) => t.id === value.theme) ?? menu.themes[0];
  const on = menu.games.filter((id) => value.mix.includes(id));
  return (
    <div className="choices">
      <div className="cups">
        {CUP_LENGTHS.map((cup) => (
          <button key={cup} type="button" className="cup" aria-pressed={cup === value.cup} onClick={() => onChange({ cup })}>
            <span className="cup-number">{menu.cups[cup]}</span>
            <span><b>{CUPS[cup].title}</b><br />{CUPS[cup].detail}</span>
          </button>
        ))}
      </div>
      {menu.themes.length > 1 && (
        <fieldset className="chips">
          <legend>Theme</legend>
          {menu.themes.map((t) => (
            <button key={t.id} type="button" aria-pressed={t === theme} onClick={() => onChange({ theme: t.id })}>{t.name}</button>
          ))}
        </fieldset>
      )}
      {menu.games.length > 1 && (
        <fieldset className="chips">
          <legend>Games in the mix</legend>
          {menu.games.map((id) => (
            <button key={id} type="button" aria-pressed={on.includes(id)} disabled={on.length === 1 && on[0] === id}
              onClick={() => onChange({ mix: on.includes(id) ? on.filter((g) => g !== id) : [...on, id] })}>{PARTY_GAMES[id].title}</button>
          ))}
        </fieldset>
      )}
    </div>
  );
}
