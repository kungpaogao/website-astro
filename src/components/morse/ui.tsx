import clsx from "clsx";
import { For, type Component } from "solid-js";
import { toneTimings } from "../../lib/morse";

export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900";

export const button = clsx(
  "min-h-11 cursor-pointer border px-2 text-sm font-medium transition-colors motion-reduce:transition-none disabled:cursor-default",
  focusRing,
);

export const secondaryButton = clsx(
  button,
  "border-black/20 bg-white text-neutral-900 enabled:hover:border-neutral-900 disabled:border-black/10 disabled:bg-transparent disabled:text-black/40",
);

export const primaryButton = clsx(
  button,
  "border-neutral-900 bg-neutral-900 text-white enabled:hover:bg-neutral-700 disabled:border-black/10 disabled:bg-black/10 disabled:text-black/40",
);

export const select = clsx(
  "min-h-11 w-full border border-black/20 bg-white px-2 text-base text-neutral-900 transition-colors hover:border-neutral-900 motion-reduce:transition-none sm:text-sm",
  focusRing,
);

export const CodeMarks: Component<{ code: string }> = (props) => {
  const tones = () => toneTimings(props.code);
  const width = () => tones().reduce((sum, t) => sum + t.duration + 1, -1);

  return (
    <svg
      viewBox={`0 0 ${width()} 1`}
      fill="currentColor"
      aria-hidden="true"
      class="h-3 w-auto sm:h-5"
    >
      <For each={tones()}>
        {(tone) => (
          <rect
            x={tone.start}
            width={tone.duration}
            height="1"
            rx={tone.duration === 1 ? 0.5 : 0}
          />
        )}
      </For>
    </svg>
  );
};
