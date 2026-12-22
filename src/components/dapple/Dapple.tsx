import clsx from "clsx";
import {
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
  Show,
  type Component,
} from "solid-js";
import { dragShadow, MIN_ELEVATION } from "../../lib/dapple/drag";
import {
  DappleRenderer,
  MAX_SPAN,
  MIN_SPAN,
  QUALITIES,
  type Scene,
} from "../../lib/dapple/renderer";
import { DEGREES, spotSize } from "../../lib/dapple/sun";

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const GAP_HEIGHT = 8;
/** Frames slower than this for a while mean the picture is too expensive. */
const SLOW_FRAME = 1 / 38;
const PATIENCE = 30;

/** The top of the screen is north, and azimuth runs clockwise from east. */
const toBearing = (azimuth: number) =>
  (Math.round(azimuth / DEGREES + 90) + 720) % 360;
const fromBearing = (bearing: number) => (bearing - 90) * DEGREES;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

const Slider: Component<{
  id: string;
  label: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step: number;
  onInput: (value: number) => void;
}> = (props) => (
  <div>
    <div class="flex items-baseline justify-between gap-2">
      <label for={props.id} class="text-stone-600">
        {props.label}
      </label>
      <output for={props.id} class="text-stone-900 tabular-nums">
        {props.text}
      </output>
    </div>
    <input
      id={props.id}
      type="range"
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      aria-valuetext={props.text}
      onInput={(event) => props.onInput(event.currentTarget.valueAsNumber)}
      class="block h-7 w-full cursor-pointer accent-stone-900"
    />
  </div>
);

const Dapple: Component = () => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [elevation, setElevation] = createSignal(56 * DEGREES);
  const [azimuth, setAzimuth] = createSignal(fromBearing(215));
  const [wind, setWind] = createSignal(calm ? 0 : 2.5);
  const [density, setDensity] = createSignal(3.6);
  const [foliage, setFoliage] = createSignal(0.52);
  const [eclipse, setEclipse] = createSignal(0);
  const [span, setSpan] = createSignal(4.5);
  const [open, setOpen] = createSignal(true);
  const [failure, setFailure] = createSignal("");

  const scene = createMemo<Scene>(() => ({
    elevation: elevation(),
    azimuth: azimuth(),
    wind: wind(),
    density: density(),
    foliage: foliage(),
    eclipse: eclipse(),
    span: span(),
  }));

  const spot = createMemo(() => {
    const { width, length } = spotSize(GAP_HEIGHT, elevation());
    return `${(width * 100).toFixed(0)} × ${(length * 100).toFixed(0)} cm`;
  });

  let canvas!: HTMLCanvasElement;
  let wake = () => {};
  createEffect(on(scene, () => wake()));

  onMount(() => {
    let tier = window.matchMedia("(pointer: coarse)").matches ? 2 : 1;
    let renderer: DappleRenderer | undefined;
    let request = 0;
    let previous = 0;
    let time = 0;
    let travel = 0;
    let breeze = wind();
    let average = 1 / 60;
    let slowFrames = 0;

    const start = () => {
      try {
        renderer = new DappleRenderer(canvas, QUALITIES[tier]);
        resize();
      } catch (error) {
        renderer = undefined;
        setFailure(error instanceof Error ? error.message : String(error));
      }
    };

    const resize = () => {
      renderer?.resize(
        canvas.clientWidth,
        canvas.clientHeight,
        Math.min(window.devicePixelRatio || 1, 2),
      );
      wake();
    };

    const watchSpeed = (elapsed: number) => {
      average += (elapsed - average) * 0.1;
      slowFrames = average > SLOW_FRAME ? slowFrames + 1 : 0;
      if (slowFrames > PATIENCE && tier < QUALITIES.length - 1) {
        tier++;
        slowFrames = 0;
        average = 1 / 60;
        renderer?.setQuality(QUALITIES[tier]);
      }
    };

    const frame = (now: number) => {
      request = 0;
      if (!renderer) return;
      const consecutive = previous > 0;
      const elapsed = consecutive ? (now - previous) / 1000 : 1 / 60;
      previous = now;
      if (consecutive && elapsed < 0.5) watchSpeed(elapsed);

      const step = Math.min(elapsed, 0.1);
      const target = wind();
      breeze += (target - breeze) * (1 - Math.exp(-step * 2.2));
      if (Math.abs(target - breeze) < 0.01) breeze = target;
      if (breeze > 0) {
        time += step;
        travel += step * breeze;
      }

      renderer.render({ ...scene(), wind: breeze }, time, travel);
      if (breeze > 0 || target > 0) request = requestAnimationFrame(frame);
      else previous = 0;
    };

    wake = () => {
      if (request === 0) request = requestAnimationFrame(frame);
    };

    const lost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(request);
      request = 0;
      renderer = undefined;
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", start);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    start();

    onCleanup(() => {
      cancelAnimationFrame(request);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", start);
      renderer?.dispose();
    });
  });

  const pointers = new Map<number, { x: number; y: number }>();
  const metersPerPixel = () =>
    span() / Math.max(canvas.clientWidth, canvas.clientHeight);
  const zoom = (factor: number) =>
    setSpan((value) => clamp(value * factor, MIN_SPAN, MAX_SPAN));
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const onPointerDown = (event: PointerEvent) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const onPointerMove = (event: PointerEvent) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const before = pointers.size === 2 ? spread() : 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 1) {
      const scale = metersPerPixel();
      const sun = dragShadow(
        elevation(),
        azimuth(),
        (event.clientX - last.x) * scale,
        (event.clientY - last.y) * scale,
      );
      setElevation(sun.elevation);
      setAzimuth(sun.azimuth);
    } else if (pointers.size === 2) {
      zoom(before / Math.max(spread(), 1));
    }
  };

  const onPointerEnd = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
  };

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Sunlight falling on the ground through the leaves of trees"
        class="fixed inset-0 z-0 h-full w-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onWheel={(event) => {
          event.preventDefault();
          zoom(Math.exp(clamp(event.deltaY, -120, 120) * 0.0015));
        }}
      />

      <div class="pointer-events-none fixed inset-x-0 bottom-0 z-10 mx-auto max-w-prose px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-0">
        <section
          aria-label="Controls"
          class={clsx(
            "pointer-events-auto border border-stone-300 bg-stone-50/95 text-sm",
            !open() && "ml-auto w-fit",
          )}
        >
          <div class={clsx("flex items-start gap-3", open() && "px-4 pt-3")}>
            <Show when={open()}>
              <div class="flex-1">
                <h1 class="font-serif text-xl leading-tight text-stone-900">
                  Dapple
                </h1>
                <p class="mt-1 text-stone-600">
                  Each spot of light is an image of the sun, thrown through a
                  gap in the leaves. Drag the shadows to move the sun. Scroll or
                  pinch to zoom.
                </p>
              </div>
            </Show>
            <button
              type="button"
              aria-expanded={open()}
              aria-controls="dapple-controls"
              onClick={() => setOpen(!open())}
              class={clsx(
                "cursor-pointer text-stone-700 underline-offset-2 hover:underline",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900",
                open() ? "-my-2 -mr-2 p-2" : "px-4 py-3",
              )}
            >
              {open() ? "Hide" : "Controls"}
            </button>
          </div>

          <div id="dapple-controls" hidden={!open()} class="px-4 pt-3 pb-3">
            <Show when={failure()}>
              <p class="mb-3 text-red-800">
                This page draws with WebGL 2, and it did not start here:{" "}
                {failure()}
              </p>
            </Show>
            <div class="grid grid-cols-2 gap-x-5 gap-y-1 sm:grid-cols-3">
              <Slider
                id="dapple-elevation"
                label="Sun height"
                value={Math.round(elevation() / DEGREES)}
                text={`${Math.round(elevation() / DEGREES)}°`}
                min={Math.round(MIN_ELEVATION / DEGREES)}
                max={90}
                step={1}
                onInput={(value) => setElevation(value * DEGREES)}
              />
              <Slider
                id="dapple-azimuth"
                label="Sun from"
                value={toBearing(azimuth())}
                text={`${toBearing(azimuth())}° ${COMPASS[Math.round(toBearing(azimuth()) / 45) % 8]}`}
                min={0}
                max={359}
                step={1}
                onInput={(value) => setAzimuth(fromBearing(value))}
              />
              <Slider
                id="dapple-wind"
                label="Wind"
                value={wind()}
                text={wind() === 0 ? "Still" : `${wind().toFixed(1)} m/s`}
                min={0}
                max={12}
                step={0.5}
                onInput={setWind}
              />
              <Slider
                id="dapple-density"
                label="Trees"
                value={density()}
                text={`${density().toFixed(1)} per 100 m²`}
                min={0.5}
                max={5}
                step={0.1}
                onInput={setDensity}
              />
              <Slider
                id="dapple-foliage"
                label="Leaves"
                value={foliage()}
                text={
                  foliage() === 0 ? "Bare" : `${Math.round(foliage() * 100)}%`
                }
                min={0}
                max={1}
                step={0.01}
                onInput={setFoliage}
              />
              <Slider
                id="dapple-eclipse"
                label="Eclipse"
                value={eclipse()}
                text={
                  eclipse() === 0 ? "None" : `${Math.round(eclipse() * 100)}%`
                }
                min={0}
                max={0.92}
                step={0.01}
                onInput={setEclipse}
              />
            </div>
            <p class="mt-2 hidden text-stone-600 sm:block">
              With the sun at this height, a pinhole {GAP_HEIGHT} m up throws a
              spot of <span class="text-stone-900 tabular-nums">{spot()}</span>.
            </p>
          </div>
        </section>
      </div>
    </>
  );
};

export default Dapple;
