import clsx from "clsx";
import type { Component } from "solid-js";
import type { Mark } from "../../lib/minesweeper/types";
import type { HintStage, MessageTone } from "./attempt";
import { ClearCheckIcon, PlayerFlagIcon } from "./Board";

export const buttonBase =
  "min-h-10 cursor-pointer border px-3 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 disabled:cursor-default";

export const secondaryButton = clsx(
  buttonBase,
  "border-neutral-300 bg-white text-neutral-800 hover:border-neutral-800 hover:bg-neutral-50 disabled:border-neutral-200 disabled:bg-stone-100 disabled:text-neutral-400",
);

export const primaryButton = clsx(
  buttonBase,
  "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800 disabled:border-neutral-300 disabled:bg-neutral-300 disabled:text-neutral-500",
);

export function hintLabel(stage: HintStage): string {
  if (stage === 1) return "Show cells";
  if (stage === 2) return "Apply hint";
  return "Hint";
}

export const ToolSwitch: Component<{
  value: Mark;
  onChange: (value: Mark) => void;
  label: string;
}> = (props) => (
  <div
    role="group"
    aria-label={props.label}
    class="inline-flex self-start border border-neutral-300 bg-white"
  >
    <button
      type="button"
      aria-pressed={props.value === "safe"}
      onClick={() => props.onChange("safe")}
      class={clsx(
        "inline-flex min-h-10 cursor-pointer items-center gap-1.5 px-3 text-sm font-medium transition-colors motion-reduce:transition-none",
        "focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900",
        props.value === "safe"
          ? "bg-neutral-900 text-white"
          : "bg-white text-neutral-700 hover:bg-neutral-50",
      )}
    >
      <ClearCheckIcon
        class={props.value === "safe" ? "text-white" : "text-green-800"}
      />
      Clear
    </button>
    <button
      type="button"
      aria-pressed={props.value === "mine"}
      onClick={() => props.onChange("mine")}
      class={clsx(
        "inline-flex min-h-10 cursor-pointer items-center gap-1.5 border-l border-neutral-300 px-3 text-sm font-medium transition-colors motion-reduce:transition-none",
        "focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900",
        props.value === "mine"
          ? "bg-neutral-900 text-white"
          : "bg-white text-neutral-700 hover:bg-neutral-50",
      )}
    >
      <PlayerFlagIcon inverted={props.value === "mine"} />
      Mine
    </button>
  </div>
);

export const FeedbackBar: Component<{
  message: string;
  tone: MessageTone;
  class?: string;
}> = (props) => (
  <p
    aria-live="polite"
    class={clsx(
      "min-h-[3.75rem] text-sm leading-snug sm:min-h-[2.75rem]",
      props.tone === "error" && "text-red-800",
      props.tone === "hint" && "text-neutral-800",
      props.tone === "done" && "font-medium text-green-800",
      props.tone === "neutral" && "text-neutral-600",
      props.class,
    )}
  >
    {props.message}
  </p>
);
