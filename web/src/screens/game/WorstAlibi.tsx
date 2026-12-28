import { LIMITS } from '@plot-twist/shared';
import { Ballot, CupProgress, Face, Head, nameOf, SkipButton, TwistStrips, waitingLine, was, whose, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

export function Final({ stage }: { stage: StageAt<'final'> }) {
  const { game } = stage;
  const teams = stage.room.players.some((p) => p.team !== null);
  const who = game.everyone
    ? 'Everyone is in.'
    : teams ? 'The best players from the top two teams are in.'
    : game.twists.some((t) => t.effects.includes('lowest')) ? `Lowest score wins, so the ${game.finalists.length} lowest are in.` : `The top ${game.finalists.length} are in.`;
  return (
    <>
      <CupProgress game={game} />
      <h1 className="huge">The final</h1>
      <p>{who} One silly crime decides the cup.</p>
      <ul className="finalists">
        {game.finalists.map((f, i) => (
          <li key={f.id} className="slap" style={{ animationDelay: `${0.2 + i * 0.2}s` }}>
            <Face stage={stage} id={f.id} size={64} /><b>{nameOf(stage, f.id)}</b><span>{f.score} {teams ? 'won for the team' : f.score === 1 ? 'cup point' : 'cup points'}</span>
          </li>
        ))}
      </ul>
      <TwistStrips twists={game.twists} />
      <div className="act">
        {!game.youAreIn && stage.me && <p>You’re on the jury.</p>}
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
      <p>{game.canVote ? 'Pick the one that will hurt.' : `The jury is choosing what to ask${stage.me ? ' you' : ''}.`}</p>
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
  const { game } = stage;
  const choices = game.statements.map((s) => ({
    id: s.id, name: nameOf(stage, s.id), disabled: game.barred.includes(s.id),
    body: (
      <span className="statement">
        <span className="statement-head"><Face stage={stage} id={s.id} size={38} /><b>{whose(stage, s.id)} alibi</b></span>
        <span>{s.alibi || 'Said nothing.'}</span>
        <span className="reply">{s.answer || 'No answer.'}</span>
      </span>
    ),
  }));
  return (
    <>
      <Head stage={stage} title="Best alibi?" note={game.canVote ? 'The final. You decide' : 'The final'} />
      {game.bribe && <div className="paper dark slap tilt-back"><strong>Psst. You took a bribe</strong><p>You score if {nameOf(stage, game.bribe)} wins. Act fair.</p></div>}
      <p className="tape">The jury asked: <b>{game.question}</b></p>
      <Ballot stage={stage} choices={choices} mine={game.mine} progress={game.progress} canVote={game.canVote} prompt="Pick the best alibi" />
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
            <strong>{was(stage, b.juror)} bribed</strong>
            <p>Paid to back {backed}. {b.paid ? 'It worked.' : 'It didn’t work.'}</p>
          </div>
        );
      })}
      <p>Votes: {game.votes.map((v) => `${nameOf(stage, v.id)} ${v.count}`).join(', ')}</p>
      <div className="act"><SkipButton stage={stage}>Who gets the cup?</SkipButton></div>
    </>
  );
}
