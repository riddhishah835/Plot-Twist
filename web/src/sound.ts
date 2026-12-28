import { memory } from './memory.ts';

/** Short tunes made on the spot, as [note in Hz, start, length] in seconds. No sound files to load. */
const TUNES = {
  tick: [[880, 0, 0.05]],
  go: [[392, 0, 0.1], [523, 0.1, 0.1], [784, 0.2, 0.2]],
  reveal: [[262, 0, 0.12], [262, 0.14, 0.12], [622, 0.3, 0.35]],
  hit: [[180, 0, 0.12], [120, 0.1, 0.25]],
  win: [[523, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.5]],
} as const;

let audio: AudioContext | null = null;
// Browsers only allow sound after a tap.
addEventListener('pointerdown', () => { audio ??= new AudioContext(); void audio.resume(); }, { capture: true });

export function playSound(name: keyof typeof TUNES): void {
  if (!audio || audio.state !== 'running' || memory.soundOff()) return;
  for (const [note, start, length] of TUNES[name]) {
    const at = audio.currentTime + start;
    const voice = new OscillatorNode(audio, { type: 'triangle', frequency: note });
    const volume = new GainNode(audio, { gain: 0 });
    volume.gain.setValueAtTime(0.16, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + length);
    voice.connect(volume).connect(audio.destination);
    voice.start(at);
    voice.stop(at + length);
  }
}
