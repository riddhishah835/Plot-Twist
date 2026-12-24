import { TWISTS, type Row, type TwistId } from '@plot-twist/shared';
import { useState } from 'react';
import { CupProgress, Face, Head, nameOf, SkipButton, Trophy, TwistStrips, useSecondsLeft, useTimeUp, type StageAt } from './parts.tsx';

export function Intro({ stage }: { stage: StageAt<'intro'> }) {
  const seconds = useSecondsLeft(stage) ?? 0;
  return (
    <>
      <CupProgress game={stage.game} />
      <div><p>Game {stage.game.number} of {stage.game.size}</p><h1 className="huge">And it’s…</h1></div>
      <div className="next-game slap tilt"><h2>Wrong Question</h2><p>One of you gets a different question. Spot who.</p></div>
      <div key={seconds} className="count slap" role="timer">{seconds || ''}</div>
      <TwistStrips twists={stage.game.twists} />
    </>
  );
}

export function Waiting({ stage }: { stage: StageAt<'waiting'> }) {
  return (
    <>
      <CupProgress game={stage.game} />
      <h1 className="huge">You’re in!</h1>
      <p>A game is running. You play from the next one.</p>
      <TwistStrips twists={stage.game.twists} />
    </>
  );
}

const ORDINAL = new Intl.PluralRules('en', { type: 'ordinal' });
const ENDING: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'st', two: 'nd', few: 'rd' };
const ordinal = (n: number) => `${n}${ENDING[ORDINAL.select(n)] ?? 'th'}`;

export function Standings({ stage }: { stage: StageAt<'standings'> }) {
  const { game, me } = stage;
  // The list is already in order, so level players share the place of the first of them.
  const placeOf = (row: Row) => game.rows.findIndex((r) => r.score === row.score && r.gain === row.gain);
  const mine = game.rows.find((r) => r.id === me);
  const place = mine ? placeOf(mine) : -1;
  const last = mine !== undefined && place > 0 && place === placeOf(game.rows.at(-1)!);
  return (
    <>
      <CupProgress game={game} />
      <div>
        <p>After game {game.number} of {game.size}{game.twists.includes('lowest') && '. Lowest score wins'}</p>
        <h1 className="huge">{place < 0 ? 'The scores' : last ? 'You’re last. Good.' : place === 0 ? 'You’re in front' : `You’re ${ordinal(place + 1)}`}</h1>
      </div>
      <ol className="rows">
        {game.rows.map((r, i) => (
          <li key={r.id} className={r.id === me ? 'pop own' : 'pop'} style={{ animationDelay: `${Math.min(game.rows.length - 1 - i, 12) * 0.09}s` }}>
            <span className="place">{placeOf(r) + 1}</span>
            <Face stage={stage} id={r.id} size={36} />
            <span className="who">{nameOf(stage, r.id)}</span>
            <span>{r.gain > 0 && `+${r.gain}`}</span>
            <strong>{r.score}</strong>
          </li>
        ))}
      </ol>
      <div className="act">
        <p>Last place changes the rules next.</p>
        <SkipButton stage={stage}>Carry on</SkipButton>
      </div>
    </>
  );
}

export function PickTwist({ stage }: { stage: StageAt<'twist'> }) {
  const { game, me } = stage;
  const [pick, setPick] = useState<TwistId | null>(null);
  const mine = game.picker === me;
  const choose = () => { if (mine && pick) stage.play({ t: 'twist', twist: pick }); };
  useTimeUp(stage, choose);
  const verb = game.scrapping ? 'scrap a rule' : 'change the rules';
  return (
    <>
      <Head stage={stage} title={mine ? `${verb[0]!.toUpperCase()}${verb.slice(1)}` : `${nameOf(stage, game.picker)} gets to ${verb}`} note={mine ? 'Everyone is waiting' : 'Last place has the power'} />
      <ul className="twists">
        {game.options.map((id) => (
          <li key={id}>
            <button type="button" className="twist" aria-pressed={pick === id} disabled={!mine} onClick={() => setPick(id)}>
              <b>{TWISTS[id].title}</b><span>{TWISTS[id].detail}</span>
            </button>
          </li>
        ))}
      </ul>
      {!game.scrapping && <TwistStrips twists={game.twists} />}
      <div className="act">
        {mine
          ? <button type="button" className="button go" disabled={!pick} onClick={choose}>{game.scrapping ? 'Scrap it' : 'Make it a rule'}</button>
          : <p>Be nice to them. Quickly.</p>}
      </div>
    </>
  );
}

export function Ruling({ stage }: { stage: StageAt<'ruling'> }) {
  const { game } = stage;
  return (
    <>
      <CupProgress game={game} />
      <h1 className="huge">{game.scrapped ? 'Rule scrapped' : 'New rule'}</h1>
      <div className={game.scrapped ? 'next-game slap tilt scrapped' : 'next-game slap tilt'}><h2>{TWISTS[game.twist].title}</h2><p>{TWISTS[game.twist].detail}</p></div>
      <p>{game.scrapped ? 'It’s gone.' : 'It stays for the rest of the cup.'}</p>
      <div className="act"><SkipButton stage={stage}>Carry on</SkipButton></div>
    </>
  );
}

export function Winner({ stage, onLobby }: { stage: StageAt<'winner'>; onLobby(): void }) {
  const { game, me } = stage;
  const you = game.winner === me;
  return (
    <>
      <div className="confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} />)}</div>
      <div className="lifted">
        <h1>{you ? 'You' : nameOf(stage, game.winner)}<br />{you ? 'win' : 'wins'}</h1>
        <div className="bob"><Trophy size={104} /><Face stage={stage} id={game.winner} size={84} /></div>
      </div>
      <p>{you ? 'The cup is yours.' : 'The cup is theirs.'} The worst alibi in the room was the best one.</p>
      <ol className="rows">
        {game.rows.map((r, i) => (
          <li key={r.id} className={r.id === me ? 'own' : ''}>
            <span className="place">{i + 1}</span><Face stage={stage} id={r.id} size={36} />
            <span className="who">{nameOf(stage, r.id)}</span><strong>{r.score}</strong>
          </li>
        ))}
      </ol>
      <div className="act">
        {stage.isHost ? <button type="button" className="button go" onClick={onLobby}>Back to the lobby</button> : <p role="status">Waiting for the host to go again.</p>}
      </div>
    </>
  );
}
