import { useState } from 'react';
import { Argument, Ballot, Face, Head, listNames, nameOf, SkipButton, suspects, was, whose, type StageAt } from './parts.tsx';

const ART = {
  cake: <><path d="M10 50l58-18 22 18v30H10z" fill="#FF8A1F" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /><path d="M10 50l58-18 22 18z" fill="#fff" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /><path d="M10 64h80" stroke="#fff" strokeWidth="6" /></>,
  gift: <><path d="M16 42h68v44H16z" fill="#DD2C12" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /><path d="M10 32h80v14H10zM44 32h12v54H44z" fill="#fff" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /></>,
  trophy: <><path d="M26 28h48c0 24-6 36-24 36S26 52 26 28z" fill="#FF8A1F" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /><path d="M46 64h8v10h12v12H34V74h12z" fill="#fff" stroke="#3B12B0" strokeWidth="4" strokeLinejoin="round" /></>,
};

/** Looks and feels the same for everyone, so nobody can tell who is stealing. */
export function Night({ stage }: { stage: StageAt<'night'> }) {
  const { game } = stage;
  const [out, setOut] = useState<string[]>([]);
  const partners = game.partners && listNames(game.partners.map((id) => nameOf(stage, id)));
  return (
    <>
      <Head stage={stage} title={`Night ${game.night} of ${game.nights}`} />
      <p className="night-line">
        {partners === null ? game.line : `You’re in on it${partners ? `, with ${partners}` : ''}. The first one you tap is the one you steal.`}
      </p>
      <ul className="slices">
        {game.owners.map((id) => (
          <li key={id}>
            <button type="button" aria-pressed={out.includes(id)} aria-label={`${whose(stage, id)}, tap`}
              onClick={() => { setOut([...out, id]); stage.play({ t: 'vote', choice: id }); }}>
              <svg width="76" height="76" viewBox="0 0 100 100" aria-hidden="true">
                {ART[game.art as keyof typeof ART] ?? ART.cake}
                <g className="flame"><path d="M50 2q12 12 0 22-12-10 0-22z" fill="#FFD91A" stroke="#3B12B0" strokeWidth="3" /></g>
              </svg>
              <span>{nameOf(stage, id)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="push">From across the room, every screen looks the same.</p>
    </>
  );
}

export function Morning({ stage }: { stage: StageAt<'morning'> }) {
  const { game } = stage;
  const robbed = game.robbed.map((id) => whose(stage, id).replace(/^Your$/, 'your'));
  const headline = robbed.length === 0 ? 'Nothing was taken' : `${listNames(robbed)} ${game.thing} is gone`;
  return (
    <>
      <Head stage={stage} title={`Morning ${game.night}`} />
      <h2 className="headline">{headline[0]!.toUpperCase() + headline.slice(1)}{robbed.length === 0 && '. Suspicious.'}</h2>
      {game.robbed.includes(stage.me) && <p><b>You get an extra GIF attack for revenge.</b></p>}
      {game.clue && <div className="paper slap tilt clue"><p>Your clue</p><h2>{game.clue}</h2><p>One of the clues going round is a lie.</p></div>}
      <p><b>Whose pockets do we search?</b></p>
      <Ballot stage={stage} narrow verb="Search" prompt="Search someone" mine={game.mine} progress={game.progress}
        choices={suspects(stage, game.members, (id) => {
          const found = game.searched.find((s) => s.id === id);
          return found ? { disabled: true, note: <span className="said none">{found.guilty ? 'Guilty' : 'Clean'}</span> } : {};
        })}>
        <Argument stage={stage} members={game.members} />
      </Ballot>
    </>
  );
}

export function Search({ stage }: { stage: StageAt<'search'> }) {
  const { game } = stage;
  const title = game.id === null ? 'Nobody was searched' : game.guilty ? 'Caught!' : 'Nothing but a receipt';
  return (
    <>
      <Head stage={stage} title={title} />
      {game.id !== null && (
        <div className="exposed">
          <Face stage={stage} id={game.id} size={130} />
          <div className="paper slap tilt">
            <h2>{game.guilty ? `${was(stage, game.id)} hiding something. Found: one ${game.thief}.` : `${was(stage, game.id)} innocent. Somebody should say sorry.`}</h2>
            {game.returnedTo && <p>{whose(stage, game.returnedTo)} {game.thing} goes back.</p>}
          </div>
        </div>
      )}
      {game.id === null && <p>You couldn’t agree, so the {game.thief} slept well.</p>}
      <div className="act"><SkipButton stage={stage}>Carry on</SkipButton></div>
    </>
  );
}

export function Replay({ stage }: { stage: StageAt<'replay'> }) {
  const { game } = stage;
  const wronged = game.searched.filter((s) => !s.guilty).map((s) => nameOf(stage, s.id));
  return (
    <>
      <Head stage={stage} title={game.thieves.length === 0 ? 'It was nobody!' : `${listNames(game.thieves.map((id) => nameOf(stage, id)))} did it`} note="The replay" />
      <ul className="thefts">
        {game.thefts.map((t, i) => (
          <li key={i} className="pop" style={{ animationDelay: `${i * 1.2}s` }}>
            <Face stage={stage} id={t.thief} size={40} />
            <span>
              <b>Night {t.night}: {nameOf(stage, t.thief)} took {whose(stage, t.victim).replace(/^Your$/, 'your')} {game.thing}</b>
              {t.said && <span className="quote">At breakfast: “{t.said}”</span>}
              {t.returned && <span>Had to give it back</span>}
            </span>
          </li>
        ))}
      </ul>
      {game.thieves.length === 0 && <p>There was no {game.thief}. You searched each other for fun.</p>}
      {game.thieves.length > 0 && game.thefts.length === 0 && <p>They never managed to take anything.</p>}
      <div className="act">
        {wronged.length > 0 && <p>Searched for nothing: {listNames(wronged)}.</p>}
        <SkipButton stage={stage}>Show the scores</SkipButton>
      </div>
    </>
  );
}
