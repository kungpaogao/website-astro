import { toneTimings } from "../../lib/morse";

/** One dot at 15 words per minute. */
const DOT_SECONDS = 0.08;
const PITCH_HZ = 600;
/** A tone that starts or stops at once makes a click. */
const FADE_SECONDS = 0.005;

export function createPlayer() {
  let context: AudioContext | undefined;
  let current: OscillatorNode | undefined;

  const stop = () => {
    current?.stop();
    current = undefined;
  };

  const play = (code: string) => {
    stop();
    context ??= new AudioContext();
    void context.resume();

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = PITCH_HZ;
    gain.gain.value = 0;
    oscillator.connect(gain).connect(context.destination);

    const origin = context.currentTime + 0.05;
    let end = origin;
    for (const { start, duration } of toneTimings(code)) {
      const from = origin + start * DOT_SECONDS;
      end = from + duration * DOT_SECONDS;
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(0.3, from + FADE_SECONDS);
      gain.gain.setValueAtTime(0.3, end - FADE_SECONDS);
      gain.gain.linearRampToValueAtTime(0, end);
    }

    oscillator.start(origin);
    oscillator.stop(end);
    current = oscillator;
  };

  const close = () => {
    stop();
    void context?.close();
    context = undefined;
  };

  return { play, stop, close };
}
