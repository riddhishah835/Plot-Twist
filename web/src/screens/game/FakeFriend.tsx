import { LIMITS } from '@plot-twist/shared';
import { Ballot, Face, Head, listNames, nameOf, SkipButton, whose, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

export function Pretend({ stage }: { stage: StageAt<'pretend'> }) {
  const { game } = stage;
  const star = game.star === stage.me;
  const name = nameOf(stage, game.star);
  return (
    <>
      <Head stage={stage} title={star ? 'You are the star' : `Be ${name}`} />
      <div className="starred"><Face stage={stage} id={game.star} size={64} /><h2 className="big-question">{game.question}</h2></div>
      <Writer stage={stage} label={star ? 'Write the truth' : `Answer as ${name}`} max={LIMITS.sketch} mine={game.mine} progress={game.progress} />
      <p className="small push">{star ? 'Keep a straight face. Your friends are about to discuss what you are like.' : `Sound like ${name}. You score for everyone who believes you.`}</p>
    </>
  );
}

export function Believe({ stage }: { stage: StageAt<'believe'> }) {
  const { game } = stage;
  const star = game.star === stage.me;
  const choices = game.options.map((text, i) => ({
    id: String(i), name: 'this one', disabled: i === game.yourFake,
    body: <span className="wide"><b>{text}</b>{i === game.yourFake && <span className="said none">Your fake</span>}</span>,
  }));
  return (
    <>
      <Head stage={stage} title="Which is real?" />
      <div className="starred"><Face stage={stage} id={game.star} size={52} /><p><b>{game.question}</b></p></div>
      <p>{star ? 'Say nothing. They are deciding what you’re like.' : `${nameOf(stage, game.star)} wrote one of these, and is watching you all decide.`}</p>
      {choices.length === 0 && <p>Nobody wrote anything. Awkward.</p>}
      <Ballot stage={stage} choices={choices} mine={game.mine} progress={game.progress} canVote={game.canVote} verb="Believe" prompt="Pick the real one" />
    </>
  );
}

export function Unmask({ stage }: { stage: StageAt<'unmask'> }) {
  const { game } = stage;
  const truth = game.options.find((o) => o.real);
  const star = nameOf(stage, game.star);
  return (
    <>
      <Head stage={stage} title="The fakes" />
      <p>{game.question}</p>
      <ul className="fakes">
        {game.options.map((o, i) => (
          <li key={o.text} className={o.real ? 'pop real' : 'pop'} style={{ animationDelay: `${i * 0.8}s` }}>
            <Face stage={stage} id={o.real ? game.star : o.writers[0]!} size={40} />
            <span>
              {o.real && <b className="stamp">The real {star === 'You' ? 'you' : star}</b>}
              <b>{o.text}</b>
              <span>{o.real
                ? o.fooled.length > 0 ? `${listNames(o.fooled.map((id) => nameOf(stage, id)))} knew it` : 'Nobody got it right'
                : `${listNames(o.writers.map((id) => nameOf(stage, id)))} fooled ${o.fooled.length === 0 ? 'nobody' : o.fooled.length === 1 ? '1 person' : `${o.fooled.length} people`}`}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="act">
        {!truth && <p>{whose(stage, game.star)} real answer never arrived, so every one of these is a lie.</p>}
        <SkipButton stage={stage}>Show the scores</SkipButton>
      </div>
    </>
  );
}
