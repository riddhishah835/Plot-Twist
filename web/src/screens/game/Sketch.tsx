import { LIMITS } from '@plot-twist/shared';
import { useState } from 'react';
import { Drawing, DrawingPad } from '../../Drawing.tsx';
import { Argument, Ballot, Face, Head, listNames, nameOf, SkipButton, suspects, useTimeUp, waitingLine, was, type StageAt } from './parts.tsx';
import { Writer } from './Writer.tsx';

function Smuggle({ thing, how }: { thing: string | null; how: string }) {
  return thing && <p className="tape slap"><b>You are the saboteur.</b> Sneak {thing} into {how}. Don’t get caught.</p>;
}

export function Draw({ stage }: { stage: StageAt<'draw' | 'describe'> }) {
  const { game } = stage;
  const [drawing, setDrawing] = useState('');
  const [again, setAgain] = useState(false);
  const send = () => { if (drawing) stage.play({ t: 'answer', text: drawing }); setAgain(false); };
  useTimeUp(stage, send);
  return (
    <>
      <Head stage={stage} title="Draw this" />
      <h2 className="headline">{game.prompt}</h2>
      <Smuggle thing={game.smuggle} how="your drawing" />
      {game.mine && !again
        ? (
          <div className="locked">
            <Drawing text={game.mine} label="Your drawing" />
            <p role="status">{waitingLine(game.progress)}</p>
            <button type="button" className="link" onClick={() => setAgain(true)}>Draw it again</button>
          </div>
        ) : (
          <>
            <DrawingPad onChange={setDrawing} />
            <div className="act"><button type="button" className="button go" disabled={!drawing} onClick={send}>Pass it on</button></div>
          </>
        )}
    </>
  );
}

export function Describe({ stage }: { stage: StageAt<'draw' | 'describe'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="What is this?" />
      {game.drawing ? <Drawing text={game.drawing} label="A drawing to describe" /> : <p>The artist ran off. It was meant to be: <b>{game.prompt}</b></p>}
      <Smuggle thing={game.smuggle} how="your words" />
      <Writer stage={stage} label="Say what you see" max={LIMITS.sketch} mine={game.mine} progress={game.progress} />
      <p className="small push">Your words get passed on. Nobody will see what you were looking at, until later.</p>
    </>
  );
}

export function Show({ stage }: { stage: StageAt<'show'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="How it went" note={`Story ${game.turn} of ${game.turns}`} />
      <p className="paper">{game.prompt}</p>
      <ol className="story">
        {game.steps.map((step, i) => (
          <li key={i} className="pop" style={{ animationDelay: `${(i + 1) * 1.8}s` }}>
            <Face stage={stage} id={step.id} size={34} />
            {step.drawing
              ? <Drawing text={step.drawing} label={`Drawn by ${nameOf(stage, step.id)}`} />
              : <span className="paper">{step.text ?? 'Handed in nothing'}</span>}
          </li>
        ))}
      </ol>
      <div className="act"><SkipButton stage={stage}>{game.turn < game.turns ? 'Next story' : 'Who did this?'}</SkipButton></div>
    </>
  );
}

export function Blame({ stage }: { stage: StageAt<'blame'> }) {
  const { game } = stage;
  return (
    <>
      <Head stage={stage} title="Who is the saboteur?" />
      <p>Someone has been sneaking <b>{game.thing}</b> into everything.</p>
      <Ballot stage={stage} narrow verb="Blame" mine={game.mine} progress={game.progress} choices={suspects(stage, game.members)}>
        <Argument stage={stage} members={game.members} />
      </Ballot>
    </>
  );
}

export function Sabotage({ stage }: { stage: StageAt<'sabotage'> }) {
  const { game } = stage;
  const wrong = game.blamed.filter((id) => !game.saboteurs.some((s) => s.id === id)).map((id) => nameOf(stage, id));
  return (
    <>
      <Head stage={stage} title={game.saboteurs.length === 0 ? 'It was nobody!' : `It was ${listNames(game.saboteurs.map((s) => (s.id === stage.me ? 'you' : nameOf(stage, s.id))))}!`} />
      {game.saboteurs.length === 0 && <p className="paper slap tilt">There was no saboteur. You are all just like this.</p>}
      {game.saboteurs.map((s) => (
        <div key={s.id} className="exposed">
          <Face stage={stage} id={s.id} size={game.saboteurs.length > 1 ? 72 : 110} />
          <div className="paper slap tilt">
            <p>{was(stage, s.id)} sneaking in</p>
            <h2>{game.thing}</h2>
            <p>It survived in {s.survived} of {game.stories} stories. {s.escaped ? 'They got away with it.' : 'Caught.'}</p>
          </div>
        </div>
      ))}
      <div className="act">
        {wrong.length > 0 && <p>Blamed for nothing: {listNames(wrong)}.</p>}
        <SkipButton stage={stage}>Show the scores</SkipButton>
      </div>
    </>
  );
}
