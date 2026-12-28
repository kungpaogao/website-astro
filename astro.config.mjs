import { defineConfig, fontProviders } from "astro/config";
import solid from "@astrojs/solid-js";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import mdx from "@astrojs/mdx";

import { rehypeAccessibleEmojis } from "rehype-accessible-emojis";
import { accessibleListItem } from "./src/lib/remark-rehype-accessible-list-item";
import ogImages from "./src/integrations/og-images";

import tailwindcss from "@tailwindcss/vite";

/**
 * Vercel serves preview deployments from a generated domain, so a preview built
 * against the production origin advertises canonical links and a social preview
 * image that live on www.andrewgao.org — production's, or a 404 for a page that
 * does not exist there yet. `VERCEL_URL` is the deployment's own domain.
 */
const site =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}/`
    : "https://www.andrewgao.org/";

/** Both styles use the same file, which slants through its `slnt` axis. */
function arealFamily(name, cssVariable, file) {
  const variant = {
    weight: "400 700",
    src: [`./src/assets/fonts/${file}`],
    display: "swap",
    // Leaves out ♥. Areal has no other card suit, and the four must match.
    unicodeRange: ["U+0-2664", "U+2666-10FFFF"],
  };

  return {
    provider: fontProviders.local(),
    name,
    cssVariable,
    options: {
      variants: [
        { ...variant, style: "normal" },
        { ...variant, style: "oblique" },
      ],
    },
  };
}

// https://astro.build/config
export default defineConfig({
  site,

  fonts: [
    arealFamily("ABC Areal", "--font-areal", "ABCAreal-Variable.woff2"),
    arealFamily(
      "ABC Areal Mono",
      "--font-areal-mono",
      "ABCArealMono-Variable.woff2",
    ),
  ],

  integrations: [
    solid(),
    react({
      include: ["**/satori.tsx"],
    }),
    sitemap({
      filter: (page) => !page.includes(".json"),
    }),
    mdx(),
    ogImages(),
  ],

  markdown: {
    rehypePlugins: [rehypeAccessibleEmojis],
    remarkRehype: {
      handlers: {
        listItem(state, node, parent) {
          return accessibleListItem(state, node, parent);
        },
      },
    },
  },

  vite: {
    plugins: [tailwindcss()],
  },
});
