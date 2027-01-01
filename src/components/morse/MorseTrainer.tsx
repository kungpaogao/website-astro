import clsx from "clsx";
import { createSignal, For, Show, type Component } from "solid-js";
import {
  LESSON_CARDS,
  loadProgress,
  saveProgress,
  type Progress,
} from "../../lib/morse-lessons";
import LearnPanel from "./LearnPanel";
import MorseFlashCards from "./MorseFlashCards";
import { focusRing } from "./ui";

type Mode = "learn" | "review";

const MODES: { id: Mode; label: string }[] = [
  { id: "learn", label: "Learn" },
  { id: "review", label: "Review" },
];

const MorseTrainer: Component = () => {
  const [mode, setMode] = createSignal<Mode>("learn");
  const [progress, setProgress] = createSignal(loadProgress());

  const update = (next: Progress) => {
    setProgress(next);
    saveProgress(next);
  };

  return (
    <div class="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Mode"
        class="grid grid-cols-2 border border-black/20 bg-white"
      >
        <For each={MODES}>
          {(item) => (
            <button
              type="button"
              aria-pressed={mode() === item.id}
              onClick={() => setMode(item.id)}
              class={clsx(
                "min-h-11 cursor-pointer text-sm font-medium",
                focusRing,
                mode() === item.id
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-900 hover:bg-black/5",
              )}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>

      <Show
        when={mode() === "learn"}
        fallback={
          <MorseFlashCards
            known={LESSON_CARDS.slice(0, Math.max(2, progress().introduced))}
          />
        }
      >
        <LearnPanel progress={progress()} onProgress={update} />
      </Show>
    </div>
  );
};

export default MorseTrainer;
