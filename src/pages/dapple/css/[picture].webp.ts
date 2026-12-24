import type { APIRoute, GetStaticPaths } from "astro";
import sharp from "sharp";
import { cssScene, type Picture } from "../../../lib/dapple/css-scene";
import { PRESETS } from "../../../lib/dapple/presets";

export const getStaticPaths = (() =>
  PRESETS.flatMap((preset) =>
    Object.entries(cssScene(preset).pictures).map(([name, picture]) => ({
      params: { picture: `${preset.id}-${name}` },
      props: { picture },
    })),
  )) satisfies GetStaticPaths;

export const GET: APIRoute<{ picture: Picture }> = async ({ props }) => {
  const { size, channels, values, lossless } = props.picture;
  const bytes = Uint8Array.from(values, (value) => Math.round(value * 255));
  const image = sharp(bytes, { raw: { width: size, height: size, channels } });
  const file = await image.webp({ quality: 80, lossless }).toBuffer();
  return new Response(new Uint8Array(file), {
    headers: { "Content-Type": "image/webp" },
  });
};
