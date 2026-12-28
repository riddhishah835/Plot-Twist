import { LIMITS } from '@plot-twist/shared';
import { Argument, Ballot, Face, Head, listNames, nameOf, Quote, SkipButton, suspects, was, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

export function Answer({ stage }: { stage: StageAt<'answer'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="Wrong Question" />
      <h2 className="big-question">{game.question}</h2>
      <Writer stage={stage} label="Your answer" kind={game.kind} max={LIMITS.answer} mine={game.mine} progress={game.progress} />
      <p className="small push">
        {game.twists.some((t) => t.effects.includes('nobody'))
          ? 'Two players may have a different question. Or nobody. It could be you.'
          : 'One player has a different question, and nobody has told them. It could be you.'}
      </p>
    </>
  );
}

export function Argue({ stage }: { stage: StageAt<'argue'> }) {
  const { game } = stage;
  const members = game.answers.map((a) => a.id);
  const note = (id: string) => {
    const text = game.answers.find((a) => a.id === id)?.text;
    return { note: <span className={text ? 'said' : 'said none'}>{text || 'No answer'}</span> };
  };
  return (
    <>
      <Head stage={stage} title="Who slipped up?" />
      <p>The question was: <b>{game.question}</b></p>
      {game.yours && <p className="tape slap"><b>It’s you.</b> You were asked: {game.yours} Talk your way out of it.</p>}
      <Ballot stage={stage} choices={suspects(stage, members, note)} mine={game.mine} progress={game.progress} narrow={game.answers.every((a) => a.text.length <= 6)}>
        <Argument stage={stage} members={members} />
      </Ballot>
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
              <p>{was(stage, o.id)} really asked</p>
              <h2>{o.question}</h2>
              <strong className={o.answer.length > 8 ? 'long' : ''}>{o.answer || 'No answer'}</strong>
            </div>
            <Quote text={o.said}>And still said</Quote>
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
