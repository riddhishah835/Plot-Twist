import { LIMITS } from '@plot-twist/shared';
import { useState } from 'react';
import { CupProgress, Face, Head, nameOf, SkipButton, TwistStrips, useTimeUp, waitingLine, type Stage, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

const possessive = (stage: Stage, id: string) => (id === stage.me ? 'Your' : `${nameOf(stage, id)}’s`);

export function Final({ stage }: { stage: StageAt<'final'> }) {
  const { game } = stage;
  const jury = stage.players.length - game.finalists.length;
  const who = jury <= 0
    ? 'Everyone is in.'
    : game.twists.includes('lowest') ? `Lowest score wins, so the ${game.finalists.length} lowest are in.` : `The top ${game.finalists.length} are in.`;
  return (
    <>
      <CupProgress game={game} />
      <h1 className="huge">The final</h1>
      <p>{who} One silly crime decides the cup.</p>
      <ul className="finalists">
        {game.finalists.map((f, i) => (
          <li key={f.id} className="slap" style={{ animationDelay: `${0.2 + i * 0.2}s` }}>
            <Face stage={stage} id={f.id} size={64} /><b>{nameOf(stage, f.id)}</b><span>{f.score} cup {f.score === 1 ? 'point' : 'points'}</span>
          </li>
        ))}
      </ul>
      <TwistStrips twists={game.twists} />
      <div className="act">
        {!game.youAreIn && <p>You’re on the jury.</p>}
        <SkipButton stage={stage}>Play Worst Alibi</SkipButton>
      </div>
    </>
  );
}

function Evidence({ items }: { items: string[] }) {
  return <ul className="evidence">{items.map((item) => <li key={item}>{item}</li>)}</ul>;
}

export function WriteAlibi({ stage }: { stage: StageAt<'alibi'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="Worst Alibi" note="The final" />
      <h2 className="big-question">{game.crime}</h2>
      {game.evidence ? (
        <>
          <div><p><b>Not you, obviously.</b> Explain how all three of these fit in:</p><Evidence items={game.evidence} /></div>
          <Writer stage={stage} label="Your alibi" long max={LIMITS.alibi} mine={game.mine} progress={game.progress} />
        </>
      ) : (
        <p role="status">The finalists are making up their stories. {waitingLine(game.progress)}</p>
      )}
    </>
  );
}

export function Reading({ stage }: { stage: StageAt<'reading'> }) {
  const { game } = stage;
  const you = game.id === stage.me;
  return (
    <>
      <Head stage={stage} title={you ? 'You explain' : `${nameOf(stage, game.id)} explains`} note={`Alibi ${game.turn} of ${game.turns}`} />
      <p>{game.crime}</p>
      <div className="exposed" key={game.id}>
        <Face stage={stage} id={game.id} size={96} />
        <blockquote className="paper slap tilt">{game.alibi || 'Said nothing. Very suspicious.'}</blockquote>
      </div>
      <div><p>Had to explain</p><Evidence items={game.evidence} /></div>
      <div className="act">
        {you && <p>Read it out loud. Sound innocent.</p>}
        <SkipButton stage={stage}>{game.turn < game.turns ? 'Next alibi' : 'Question them'}</SkipButton>
      </div>
    </>
  );
}

export function PickQuestion({ stage }: { stage: StageAt<'question'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title={game.tieBreak ? 'It’s a tie!' : 'Trick question'} note={game.tieBreak ? 'One more question' : 'The final'} />
      <p>{game.canVote ? 'Pick the one that will hurt.' : 'The jury is choosing what to ask you.'}</p>
      <ul className="twists">
        {game.options.map((option, i) => (
          <li key={option}><button type="button" className="twist" aria-pressed={game.mine === i} disabled={!game.canVote} onClick={() => stage.play({ t: 'vote', choice: String(i) })}><b className="plain">{option}</b></button></li>
        ))}
      </ul>
      <p role="status" className="push">{(game.mine !== null || !game.canVote) && waitingLine(game.progress)}</p>
    </>
  );
}

export function Cross({ stage }: { stage: StageAt<'cross'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title={game.youAnswer ? 'Answer the jury' : 'The jury asks'} note="The final" />
      <h2 className="big-question tape slap">{game.question}</h2>
      {game.youAnswer
        ? <Writer stage={stage} label="Your answer" max={LIMITS.juryAnswer} mine={game.mine} progress={game.progress} />
        : <p role="status">Watch them sweat. {waitingLine(game.progress)}</p>}
    </>
  );
}

export function Jury({ stage }: { stage: StageAt<'jury'> }) {
  const { game, me } = stage;
  const [pick, setPick] = useState(game.mine);
  const vote = () => { if (pick && pick !== game.mine) stage.play({ t: 'vote', choice: pick }); };
  useTimeUp(stage, vote);
  return (
    <>
      <Head stage={stage} title="Best alibi?" note={game.canVote ? 'The final. You decide' : 'The final'} />
      {game.bribe && <div className="paper dark slap tilt-back"><strong>Psst. You took a bribe</strong><p>You score if {nameOf(stage, game.bribe)} wins. Act fair.</p></div>}
      <p className="tape">The jury asked: <b>{game.question}</b></p>
      <ul className="statements">
        {game.statements.map((s) => {
          const inside = (
            <>
              <span className="statement-head"><Face stage={stage} id={s.id} size={38} /><b>{possessive(stage, s.id)} alibi</b></span>
              <span>{s.alibi || 'Said nothing.'}</span>
              <span className="reply">{s.answer || 'No answer.'}</span>
            </>
          );
          return (
            <li key={s.id}>
              {game.canVote && s.id !== me
                ? <button type="button" className="statement" aria-pressed={pick === s.id} onClick={() => setPick(s.id)}>{inside}</button>
                : <div className="statement">{inside}</div>}
            </li>
          );
        })}
      </ul>
      <div className="act stick">
        {(game.mine || !game.canVote) && <p role="status">{game.canVote ? 'Your vote is in. ' : 'The votes are coming in. '}{waitingLine(game.progress)}</p>}
        {game.canVote && (
          <button type="button" className="button go" disabled={!pick || pick === game.mine} onClick={vote}>
            {!pick ? 'Pick the best alibi' : `${pick === game.mine ? 'Voted' : 'Vote'} for ${nameOf(stage, pick)}`}
          </button>
        )}
      </div>
    </>
  );
}

export function Verdict({ stage }: { stage: StageAt<'verdict'> }) {
  const { game, me } = stage;
  return (
    <>
      <CupProgress game={game} />
      <h1 className="huge">Guilty: {nameOf(stage, game.guilty)}</h1>
      <div className="cell shake">
        <Face stage={stage} id={game.guilty} size={150} />
        <svg viewBox="0 0 230 230" aria-hidden="true"><path d="M36 8v214M88 8v214M142 8v214M194 8v214" stroke="#3B12B0" strokeWidth="9" /></svg>
      </div>
      <div className="paper slap tilt"><p>The sentence</p><h2>{game.sentence}</h2></div>
      {game.bribes.map((b) => {
        const backed = b.finalist === me ? 'you' : nameOf(stage, b.finalist);
        return (
          <div key={b.juror} className="paper dark slap tilt-back" style={{ animationDelay: '1.2s' }}>
            <strong>{b.juror === me ? 'You were' : `${nameOf(stage, b.juror)} was`} bribed</strong>
            <p>Paid to back {backed}. {b.paid ? 'It worked.' : 'It didn’t work.'}</p>
          </div>
        );
      })}
      <p>Votes: {game.votes.map((v) => `${nameOf(stage, v.id)} ${v.count}`).join(', ')}</p>
      <div className="act"><SkipButton stage={stage}>Who gets the cup?</SkipButton></div>
    </>
  );
}
