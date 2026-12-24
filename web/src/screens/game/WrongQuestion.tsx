import { LIMITS, NOBODY } from '@plot-twist/shared';
import { useState } from 'react';
import { Face, Head, listNames, nameOf, SkipButton, useTimeUp, waitingLine, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

export function Answer({ stage }: { stage: StageAt<'answer'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="Wrong Question" />
      <h2 className="big-question">{game.question}</h2>
      <Writer stage={stage} label="Your answer" kind={game.kind} max={LIMITS.answer} mine={game.mine} progress={game.progress} />
      <p className="small push">
        {game.twists.includes('nobody')
          ? 'Two players may have a different question. Or nobody. It could be you.'
          : 'One player has a different question, and nobody has told them. It could be you.'}
      </p>
    </>
  );
}

export function Argue({ stage }: { stage: StageAt<'argue'> }) {
  const { game, me } = stage;
  const [pick, setPick] = useState(game.mine);
  const [line, setLine] = useState('');
  const vote = () => { if (pick && pick !== game.mine) stage.play({ t: 'vote', choice: pick }); };
  useTimeUp(stage, vote);

  const short = game.answers.every((a) => a.text.length <= 6);
  const pickName = pick === NOBODY ? 'nobody' : pick ? nameOf(stage, pick) : '';
  const canPickNobody = game.twists.includes('nobody');
  return (
    <>
      <Head stage={stage} title="Who slipped up?" />
      <p>The question was: <b>{game.question}</b></p>
      {game.yours && <p className="tape slap"><b>It’s you.</b> You were asked: {game.yours} Talk your way out of it.</p>}
      <ul className={short ? 'suspects two' : 'suspects'}>
        {game.answers.map((a) => {
          const inside = (
            <>
              <Face stage={stage} id={a.id} size={38} />
              <span className="who">{nameOf(stage, a.id)}</span>
              <span className={a.text ? 'said' : 'said none'}>{a.text || 'No answer'}</span>
            </>
          );
          return (
            <li key={a.id}>
              {a.id === me
                ? <div className="suspect own">{inside}</div>
                : <button type="button" className="suspect" aria-pressed={pick === a.id} onClick={() => setPick(a.id)}>{inside}</button>}
            </li>
          );
        })}
        {canPickNobody && <li><button type="button" className="suspect" aria-pressed={pick === NOBODY} onClick={() => setPick(NOBODY)}><span className="who">Nobody slipped up</span></button></li>}
      </ul>
      <ul className="lines" aria-live="polite">
        {game.lines.slice(-4).map((l, i) => (
          <li key={`${game.lines.length - i}-${l.id}`}><Face stage={stage} id={l.id} size={30} /><span><b className="unseen">{nameOf(stage, l.id)}: </b>{l.text}</span></li>
        ))}
      </ul>
      <form className="say" onSubmit={(e) => { e.preventDefault(); if (line.trim()) { stage.play({ t: 'say', text: line }); setLine(''); } }}>
        <input aria-label="Say something" placeholder="Accuse someone" autoComplete="off" maxLength={LIMITS.line} enterKeyHint="send" value={line} onChange={(e) => setLine(e.target.value)} />
        <button disabled={!line.trim()}>Send</button>
      </form>
      <div className="act stick">
        {game.mine && <p role="status">Your vote is in. {waitingLine(game.progress)}</p>}
        <button type="button" className="button go" disabled={!pick || pick === game.mine} onClick={vote}>
          {!pick ? 'Pick someone' : pick === game.mine ? `Voted for ${pickName}` : `Vote for ${pickName}`}
        </button>
      </div>
    </>
  );
}

export function Reveal({ stage }: { stage: StageAt<'reveal'> }) {
  const { game, me } = stage;
  const names = game.odd.map((o) => (o.id === me ? 'you' : nameOf(stage, o.id)));
  return (
    <>
      <Head stage={stage} title={names.length === 0 ? 'It was nobody!' : `It was ${listNames(names)}!`} />
      {game.odd.length === 0 && <p className="paper slap tilt">You all had the same question. You argued for nothing.</p>}
      {game.odd.map((o) => {
        const you = o.id === me;
        return (
          <section key={o.id} className="exposed">
            <Face stage={stage} id={o.id} size={game.odd.length > 1 ? 72 : 120} />
            <div className="paper slap tilt">
              <p>{you ? 'You were' : `${nameOf(stage, o.id)} was`} really asked</p>
              <h2>{o.question}</h2>
              <strong className={o.answer.length > 8 ? 'long' : ''}>{o.answer || 'No answer'}</strong>
            </div>
            {o.said && <div className="paper dark slap tilt-back"><p>And still said</p><strong>“{o.said}”</strong></div>}
            <p><b>{o.escaped ? `${you ? 'You' : nameOf(stage, o.id)} got away with it.` : 'Caught.'}</b></p>
          </section>
        );
      })}
      <div className="act">
        <p>
          {game.voters === 0 ? 'Nobody voted.' : game.right === 0 ? 'Nobody got it right.' : `${game.right} of ${game.voters} voters got it right`}
          {game.right > 0 && (game.youWereRight === null ? '.' : game.youWereRight ? ', and you were one of them.' : '. You didn’t.')}
        </p>
        <SkipButton stage={stage}>Show the scores</SkipButton>
      </div>
    </>
  );
}
