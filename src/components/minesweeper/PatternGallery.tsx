import { For, type Component } from "solid-js";
import { LESSONS } from "../../lib/minesweeper/lessons";
import type { PatternId } from "../../lib/minesweeper/types";
import PatternPreview from "./PatternPreview";

const PatternGallery: Component<{
  cardRef: (id: PatternId, el: HTMLAnchorElement) => void;
}> = (props) => (
  <div class="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3 sm:grid-cols-4">
    <For each={LESSONS}>
      {(lesson) => (
        <a
          href={`#${lesson.id}`}
          ref={(el) => props.cardRef(lesson.id, el)}
          class="flex min-w-0 flex-col border border-neutral-200 bg-white transition-colors hover:border-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 motion-reduce:transition-none"
        >
          <PatternPreview lesson={lesson} />
          <span class="border-t border-neutral-200 px-1.5 py-2 text-center text-sm font-medium break-words text-neutral-900">
            {lesson.title}
          </span>
        </a>
      )}
    </For>
  </div>
);

export default PatternGallery;
