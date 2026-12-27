# CLAUDE.md - AI Assistant Guide

This document provides comprehensive guidance for AI assistants working with this Astro-based personal website codebase.

## Project Overview

**Website:** https://www.andrewgao.org/
**Framework:** Astro 6
**Package Manager:** pnpm (with shamefully-hoist=true)
**Node Version:** Uses modern ES modules (type: "module")
**Deployment:** Vercel

### Tech Stack

- **Frontend Framework:** Astro (SSG)
- **UI Libraries:** Solid.js (interactive components), React (only to support Satori, see [Multi-Framework Strategy](#2-multi-framework-strategy))
- **Content:** MDX with Notion CMS integration
- **Styling:** Tailwind CSS 4 (via Vite plugin)
- **Typography:** Custom variable fonts (Inter, Newsreader)
- **Maps:** Leaflet with Solid.js wrapper
- **Testing:** Vitest with coverage support
- **Build Tools:** Jiti (TypeScript execution), Prettier, Sharp

### Key Features

- Notion-powered CMS for blog posts, projects, and knowledge entries
- Interactive map visualization of places
- Dynamic navigation from Notion database
- Pre-build content synchronization
- SEO-optimized with sitemap generation
- Custom MDX content collections
- Per-page social preview images generated at build time with Satori
- Playable contract bridge game with double dummy analysis (`/bridge`)
- Tree shadow simulator with physically correct dappled light (`/dapple`)
- Minesweeper pattern lessons and generated puzzles (`/mines`)

---

## Directory Structure

```
website-astro/
├── src/
│   ├── components/          # UI components (Astro, React, Solid.js)
│   │   ├── bridge/         # Bridge table UI (Solid.js)
│   │   ├── dapple/         # Tree shadow canvas and controls (Solid.js)
│   │   ├── minesweeper/    # Pattern lessons and practice (Solid.js)
│   │   ├── Navigation.astro # Header navigation (Notion-powered)
│   │   ├── Navigation.tsx   # Solid.js menu, not imported by any page
│   │   ├── Head.astro      # SEO meta tags component
│   │   ├── Map.tsx         # Solid.js Leaflet map
│   │   ├── Icon.tsx        # Icon library component
│   │   ├── ReadingEntry.astro # Knowledge entry display
│   │   └── BottomNavigation.tsx # Mobile navigation
│   ├── content/            # MDX content collections (auto-generated)
│   │   ├── blog/           # Blog posts from Notion
│   │   └── projects/       # Project entries from Notion
│   ├── layouts/
│   │   └── Layout.astro    # Main layout wrapper
│   ├── lib/                # Core utilities and integrations
│   │   ├── bridge/               # Bridge engine (rules, robots, analysis)
│   │   ├── dapple/               # Tree shadow simulator (sun, trees, WebGL)
│   │   ├── minesweeper/          # Puzzle solver, reasoning steps, generator
│   │   ├── notion-client.ts      # Notion API client singleton
│   │   ├── notion-cms.ts         # Database/block querying
│   │   ├── notion-parse.ts       # Notion → Markdown converter
│   │   ├── notion-cms-page.ts    # Page property retrieval
│   │   ├── notion-cms-asset.ts   # Media file downloads
│   │   ├── notion-download.ts    # Pre-build sync script
│   │   ├── og.ts                 # Social preview paths and titles
│   │   ├── og-image.ts           # Social preview card (Satori)
│   │   ├── og-meta.ts            # Meta tag reader for rendered pages
│   │   ├── satori-fonts.ts       # Fonts for build-time rendering
│   │   └── tests/               # Vitest test files
│   ├── integrations/       # Astro build integrations
│   │   └── og-images.ts    # Writes dist/og/**.png after the build
│   ├── pages/              # File-based routing
│   │   ├── index.astro     # Home page
│   │   ├── blog/           # Blog listing and posts
│   │   ├── projects/       # Projects listing and pages
│   │   ├── bridge.astro    # Bridge game against three robots
│   │   ├── dapple.astro    # Tree shadow simulator
│   │   ├── mines.astro     # Minesweeper patterns
│   │   ├── read.astro      # Knowledge/reading log
│   │   ├── places.astro    # Interactive places map
│   │   ├── design.astro    # Design/style guide
│   │   └── 404.astro       # Custom 404 page
│   ├── styles/             # CSS configuration
│   │   ├── global.css      # Global imports and utilities
│   │   ├── prose.css       # Typography overrides
│   │   ├── fonts.css       # Font theme variables
│   │   ├── breakpoints.ts  # Tailwind breakpoints as numbers
│   │   ├── animations.css  # Custom animations
│   │   └── leaflet.css     # Map library overrides
│   ├── assets/             # Local image assets
│   ├── content.config.ts   # Content collections configuration
│   └── env.d.ts           # TypeScript environment types
├── scripts/
│   └── index.ts           # Build-time Notion sync script
├── public/                # Static assets (fonts, icons, data)
│   ├── tests/            # Test fixtures
│   └── places.json       # Google Maps scrape output, not read by the site
├── astro.config.mjs      # Astro configuration
├── tsconfig.json         # TypeScript configuration
├── prettier.config.cjs   # Code formatting rules
├── vercel.json          # Deployment configuration
└── package.json         # Dependencies and scripts
```

---

## Development Workflows

### Getting Started

```bash
# Install dependencies
pnpm install

# Start development server (syncs Notion content first)
pnpm dev

# Build for production (syncs Notion content first)
pnpm build

# Preview production build
pnpm preview

# Run tests
pnpm test

# Generate coverage report
pnpm coverage
```

### Pre-Build Hooks

Both `pnpm dev` and `pnpm build` run `jiti scripts/index.ts` first, which:
1. Syncs blog posts from Notion (`NOTION_BLOG_DB_ID`)
2. Syncs project entries from Notion (`NOTION_PROJECTS_DB_ID`)
3. Downloads assets locally
4. Generates MDX files with YAML frontmatter in `src/content/`

### Build Output

- **Development:** `astro dev` starts local server on port 4321 (default)
- **Production:** `astro build` outputs to `dist/` directory
- **Static:** All pages are statically generated at build time

---

## Content Management

### Notion as CMS

This project uses **Notion databases as a headless CMS**. Content is synced at build time and converted to local MDX files.

The database and page IDs come from environment variables, listed in [Environment Setup](#environment-setup).

#### Database Schema

Both collections use this frontmatter (defined in `src/content.config.ts`):

```typescript
{
  lastEditedTime: Date,     // Modification timestamp
  published: string,        // Publication date
  description: string,      // SEO description
  path: string,            // Canonical URL path; the served route is the entry's `id`
  dates: string,           // Optional date range (projects only)
  tags: string,            // Comma-separated tags
  public: string,          // "true" or "false"
  title: string            // Post/project title
}
```

#### Content Sync Process

1. **Query:** `queryNotionDatabase()` fetches all pages where `public: true`
2. **Parse:** `getBlock()` fetches blocks and one level of children, and `parseBlocks()` converts them to Markdown
3. **Assets:** Images downloaded to `src/assets/`, other media to `public/assets/`
4. **Write:** MDX file created at `src/content/[collection]/[id].mdx`
5. **Incremental:** Only updates if `lastEditedTime` changed

**Code Reference:** `src/lib/notion-download.ts:downloadPostsAsMdx()`

### Notion Block Conversion

**Supported Notion Block Types:**
- Paragraphs, Headings (H1-H3)
- Bulleted/Numbered/To-do lists
- Quotes, Code blocks
- Tables (with headers)
- Images, Videos, PDFs, Audio
- Embeds (rendered as links)
- Callouts (rendered as code blocks), Toggles (nested children do not render correctly)

**Rich Text Annotations:**
- Bold, Italic, Strikethrough, Underline
- Inline code
- Links (internal and external)
- Colors (converted to Tailwind classes)

**Code Reference:** `src/lib/notion-parse.ts:parseBlocks()`

---

## Architecture Patterns

### 1. Notion-as-CMS Pattern

```
Notion Databases → Pre-build Sync → Local MDX Files → Astro Build → Static HTML
```

**Why this approach?**
- **Performance:** Static generation is faster than runtime API calls
- **Reliability:** Site works even if Notion API is down
- **Cost:** No API rate limit concerns in production
- **Incremental:** Only syncs changed content

### 2. Multi-Framework Strategy

- **Astro:** Layouts, routing, static content, and images (`<Image />` from `astro:assets`)
- **Solid.js:** Interactive components (map, bridge, dapple, minesweeper), loaded with `client:only="solid-js"`
- **React:** Only supports Satori. The integration's `include` in `astro.config.mjs` covers `satori.tsx` and nothing else

### 3. Build-Time Data Fetching

Pages fetch Notion data at build time:

```astro
---
// src/pages/index.astro
import { getBlock } from "../lib/notion-cms";
import { getPageProperties } from "../lib/notion-cms-page";
import { parseBlocks } from "../lib/notion-parse";
import { marked } from "../lib/marked";

const pageId = import.meta.env.NOTION_PAGE_ID_HOME;
const properties = await getPageProperties(pageId);
const content = marked.parse(parseBlocks(await getBlock(pageId)));
---
```

This runs **once per build**, not on every request.

---

## Component Guidelines

### Layout.astro Props

```typescript
interface Props {
  title: string;            // Page title (appears in <title> and OG tags)
  description: string;      // Meta description for SEO
  path: string;            // Current page path (for canonical URL)
  imageUrl?: string;       // Overrides the generated social preview image
  className?: string;      // Additional classes for the wrapper around page content
  bodyClassName?: string;  // Additional classes for <body>
  mainClassName?: string;  // Additional classes for <main>
  isNavigationFixed?: boolean; // Whether navigation is sticky (default: true)
}
```

**Usage:**

```astro
---
import Layout from "../layouts/Layout.astro";
---

<Layout
  title="Page Title"
  description="Page description for SEO"
  path="/page-slug"
>
  <!-- Page content here -->
</Layout>
```

Content goes in the default slot. The named slots are `head` (extra `<head>` tags) and `main-p-0` (content without the page padding). Astro drops content sent to any other slot name.

### Head.astro (SEO Component)

Automatically generates:
- `<title>` tag
- Meta description
- Open Graph tags (og:title, og:description, og:image, og:url)
- Twitter Card tags
- Canonical URL
- Viewport meta tag

**Exported by Layout.astro**, so use Layout instead of calling directly.

### Social Preview Images

Every page gets its own `og:image`: a 1200×630 card carrying the page's title
and description under a black banner shaped like the site's navigation. Satori
renders it, sharp rasterizes it, and it all happens at build time.

| File | Responsibility |
| --- | --- |
| `src/lib/og.ts` | Site name, image size, and the route → image path mapping shared by the page and the build |
| `src/lib/og-image.ts` | The card itself: `renderOgSvg` for previewing, `renderOgPng` for the build |
| `src/lib/og-meta.ts` | Reads `<meta>` tags back out of rendered HTML |
| `src/lib/satori-fonts.ts` | The `ttf`/`woff` fonts Satori can read (see `public/fonts/`) |
| `src/integrations/og-images.ts` | `astro:build:done` hook that writes `dist/og/**.png` |

**How a page's text reaches its image.** The integration runs after the pages
are written and takes each page's title and description from its own `og:`
meta tags, rather than re-querying Notion. The page component that already
computed them stays the only source, and a new page picks up a preview image
without being registered anywhere.

**Things to know:**

- The image path comes from the *rendered route*, not the `path` prop —
  collection entries take `path` from Notion and it does not always match where
  they are served. `/blog/boba` → `dist/og/blog/boba.png`; home → `og/index.png`.
- Passing `imageUrl` to `Layout` opts a page out. The integration notices that
  its `og:image` points elsewhere and skips it.
- Titles are set in Newsreader and everything else in Inter, matching the page
  being previewed, plus a 1.5 kB one-glyph Noto Sans SC subset for the banner's
  高: the site itself sets that character in Arial and leans on the reader's OS
  for a CJK fallback, which Satori has no equivalent of. Satori reads `ttf`,
  `otf` and `woff` but not the variable `woff2` the site serves, so each of
  these is a separate converted copy in `public/fonts/`; see `satori-fonts.ts`
  for how they were made, and add a fourth only if it earns its keep.
- Only the build writes the PNGs, so `og:image` URLs 404 under `astro dev`.
  To iterate on the design, `/design` renders the card inline as SVG.

### Navigation Component

Navigation menu is **dynamically generated from Notion database** (`NOTION_DB_ID_PAGES`).

**Code Reference:** `src/components/Navigation.astro`

To add/edit navigation items, update the Notion database.

### Icon Component (Solid.js)

```tsx
import { Icon } from '@components/Icon';

<Icon iconName="home" className="w-6 h-6" />
```

**Available icons:** `home`, `project`, `about`, `menu`, `close`

### Map Component (Solid.js)

Interactive Leaflet map for places visualization:

```tsx
import Map from '@components/Map';

<Map client:only="solid-js" places={places} />
```

**Data source:** the Notion places database (`NOTION_DB_ID_PLACES`), queried in `src/pages/places.astro`. `src/lib/places.ts` is a separate script that scrapes Google Maps into `public/places.json` and copies new places to Notion.

**Features:**
- Stadia Maps tile provider
- Dynamic marker visibility based on zoom level
- Custom bounds and min zoom
- Pins become dots when zoomed out

**Code Reference:** `src/components/Map.tsx`

---

## Bridge Game

`/bridge` is a self-contained contract bridge game: you sit South against three
robots, and when the board is over a double dummy solver reviews your auction and
your play. Everything runs in the browser — there is no server component.

### Engine (`src/lib/bridge/`)

| File | Responsibility |
| --- | --- |
| `cards.ts` | Card, suit, strain and seat primitives |
| `deal.ts` | Dealing, PBN serialization, vulnerability |
| `auction.ts` | Call legality, auction state, contract resolution |
| `play.ts` | Trick play state machine, follow-suit rules, void inference |
| `scoring.ts` | Duplicate scoring and IMPs |
| `evaluation.ts` | Hand evaluation (HCP, shape, support points) |
| `bidding.ts` | SAYC-style bidding engine; every call carries a reason |
| `sampler.ts` | Constrained random layouts consistent with what a robot knows |
| `bot-play.ts` | Card play robot: sample layouts, solve each, play the best average |
| `dds-solver.ts` | Domain wrapper over the `bridge-dds` wasm solver |
| `dds.worker.ts` | Web worker hosting the solver |
| `engine-client.ts` | Main thread promise API over the worker |
| `analysis.ts` | Post mortem: par, best contract, per-bid and per-card review |
| `share.ts` | Packs a finished board into a ~50 character URL code |
| `history.ts` | The boards you have finished, kept in `localStorage` |

### Key invariants

- **You turn both of your side's hands.** `controlledSeats` in `play.ts` is the
  one answer to "whose cards does South play": declaring, it is declarer's and
  dummy's, whichever of the two the auction sat you in — so a board where South
  is dummy is played from North rather than watched. The table's `humanControls`
  and the play review in `analysis.ts` both read it, so what you were allowed to
  play and what you get marked on cannot drift apart.
- **Robots cannot cheat.** `buildPlayRequest` copies only the cards a seat is
  entitled to see into the worker message, so a hidden hand is not in the
  payload at all.
- **Solver conventions are pinned by tests.** `resTable[strain][declarer]`,
  `SolveBoardPBN` scoring from the point of view of the side on lead, and
  `AnalysePlayPBN` scoring for the declaring side are all verified in
  `src/lib/tests/bridge-dds.test.ts`. Change them at your peril.
- **`AnalysePlayPBN` stops early.** A complete 52 card trace returns 49 values,
  because the last trick is forced.
- **Bidding order is not suit order.** `Suit` values run spades..clubs to match
  the solver; `strainOrdinal` in `auction.ts` maps them to auction order.
- **Par is not "your best score".** `parScore` on the analysis is the double
  dummy equilibrium between two perfect sides, so it can be negative, and a
  robot's error can leave you ahead of it. The best contract *your* side could
  buy undisturbed is the separate `bidding.best`.
- **The bidding review grades two different things, and must not conflate
  them.** `bidding.notes` compares each of *your* calls against the reference
  bidder in `bidding.ts`; `bidding.best` is read off the double dummy table with
  all 52 cards face up. They disagree routinely — a textbook auction stops in
  game on 26 HCP while the solver reports a cold slam — so `biddingSummary`
  branches on whether every note agreed before it will call a better contract
  "the better spot". When they all agree it reports `closing` (the last bid your
  side made, usually partner's) and `combinedHcp` instead of implying a mistake.
- **Board codes are versioned.** `share.ts` writes a version nibble and indexes
  cards by their position in the legal move list, so any change to `legalPlays`
  ordering or to the field layout must bump `VERSION` or old links will decode
  to the wrong board.
- **A board goes on screen whole.** The review reads several signals at once —
  the analysis, the record the replay walks, the board itself — and a replay
  handed one board's cards with another's contract throws on the first card it
  cannot play. `beginBoard`, `openBoardCode` and the end of `reviewBoard`
  therefore write their signals inside Solid's `batch`, so no render ever sees
  half of one board and half of the next.

### Replay, replaying, and history

The review is not the end of a board, and two different things there are called
replaying: watching the hand back, and playing it again.

`Replay.tsx` walks the trace one card at a time — the four hands as a bridge
diagram, the trick in the middle of it, and the play review's note on a card shown
as that card comes up. It works from the same `BoardRecord` the share link carries,
so a board someone sent you replays exactly like one you played.

**Play this hand again** deals the same fifty two cards, dealer and vulnerability
back for another go from the first call. `beginBoard` in `BridgeGame.tsx` is the
single way a board goes up to be bid and played — `startBoard` hands it a freshly
dealt board, `playHandAgain` hands it the one already on screen, which is why a
board opened from a link or the history can be played as well as read. The robots
bid from their own cards and the auction in front of them, so the auction only
diverges where you do; their card play resamples the hidden hands, so the defense
does not repeat itself. Each go is filed separately, since a different auction or
play is a different board code, and carries its `attempt` number: that is what the
review compares against and what tells two rows of board 3 apart in the table.

`history.ts` files every finished board in `localStorage` under its board code,
which doubles as the entry's identity: reopening a board does not file it twice.
`History.tsx` puts the table below the share link once there is more than one
board in it, and each row links to `?b=<code>` — a real link, so it opens in a new
tab, but clicked plainly it swaps the board in place. Storage is optional
throughout; a browser that refuses it loses the table and nothing else.

### Tests

`bridge-dds` (solver conventions), `bridge-bidding` (auction mechanics, openings,
responses, 200 random auctions that must terminate), `bridge-game` (a full board
bid and played by robots, then reviewed, plus the replay's per-card positions),
`bridge-share` (board code round trips, including passed out and redoubled
boards), and `bridge-history` (storage, deduplication and junk in the store).

---

## Tree Shadow Simulator

`/dapple` shows sunlight on the ground under trees, seen from straight above.
Everything is computed in the browser with raw WebGL 2, with no library.

A gap in the leaves is a pinhole, so each spot of light is an image of the sun's
0.533° disc. All of the look follows from getting that right.

### Engine (`src/lib/dapple/`)

| File | Responsibility |
| --- | --- |
| `sun.ts` | Sun direction, color, spot size, and sample points on the disc |
| `tree.ts` | Grows a tree model: trunk, limbs, twigs, about 36,000 leaves |
| `grove.ts` | Where trees stand at a given density |
| `slices.ts` | How height maps to texture channels, in TypeScript and GLSL |
| `shaders.ts` | The three passes: canopy, light, ground |
| `renderer.ts` | WebGL resources, culling and draw calls |
| `drag.ts` | Turns a drag of the shadow into a sun position |
| `presets.ts` | Named scenes. `/dapple#light-balls` opens one directly |

### Key invariants

- **Multiply along a ray, then add up the rays.** The light pass takes the
  product of all slices for one point on the sun before it sums over the disc.
  To blur each slice and multiply the results is cheaper and wrong.
- **Slices live in the plane square to the sun.** A leaf and its shadow have the
  same coordinates there, and the solar disc is a circle at every sun angle.
  The stretch on the ground comes from the mapping back.
- **Trunks are not sliced.** The first two channels hold wood below the crown as
  coverage and height, so that its shadow softens continuously. Fixed slices
  show a step there. `CROWN_FLOOR` must stay below the lowest leaf.
- **Round spots need height.** A spot is round when the sun's image is larger
  than the gap, and bright when it is not much larger. `lift` raises the whole
  crown and `leafSize` widens the gaps. The slices follow `lift`.
- **Exposure adapts.** The ground shader reads the mean light from the last mip
  of the light buffer, because spots under a tall canopy are far dimmer than
  open sun.
- **Density adds trees and never moves them.** Each site has a fixed rank.
- **No trunk stands in the picture.** The camera is above the canopy, which is
  not drawn, so a trunk's base would look detached. `plantTrees` moves such a
  tree to the edge of the largest zoom.
- **Still air costs nothing.** The loop stops when the wind is zero.

### Checking the light

Unit tests (`dapple.test.ts`) cover the geometry. To check a change to the light
pass, compare it with brute force: for each of 40 or more points on the disc,
draw the canopy with the sun exactly there and no blur, and average the results.
The renderer gave a correlation of 0.98 to 0.99 in both presets and at 25°. Use a
scene with some light in it, because a dense grove is almost black and the
number then means little.

---

## Minesweeper Patterns

`/mines` teaches common patterns with preset boards, then generates random
puzzles for them. The gallery links to each lesson by hash (`/mines#1-3-1`). A
practice board is named in the query string as `?p=<id>`, encoded by
`puzzle-id.ts`. The board on screen is the source of truth and the URL mirrors
it. The id is versioned: bump the version when the generator or the order of
`PATTERN_IDS` changes, because old links would otherwise open a different
board. A puzzle is a frozen position: marking a cell never reveals a number,
and the player marks only the cells that can be proved.

The engine is in `src/lib/minesweeper/`: `types.ts` (shared vocabulary),
`solver.ts` (exhaustive search), `steps.ts` (the taught rules, with an
explanation for each step), `chord.ts` (clicking a number to clear around it),
`generator.ts`, `lessons.ts` and `puzzle-id.ts`. The UI is in
`src/components/minesweeper/`, and `attempt.ts` holds the marking and hint
logic that lessons and practice share.

### Key invariants

- **`solve` is the truth and `steps` is the teaching.** The rules in `steps.ts`
  prove their own conclusions and never call `solve`. The generator accepts a
  board only when both agree on every cell, so hints never run dry.
- **A puzzle needs its pattern.** Except for the two counting patterns, a board
  that counting alone can finish is rejected.
- **A chord cannot be wrong.** Only correct marks are ever accepted, so once a
  number has all its mines, its other neighbors are clear.
- **No deduction uses the total mine count**, because the page never gives it.
- **Boards are at most 7 columns wide**, so that cells stay large enough to tap
  on a 320px screen.

---

## Styling Conventions

### Tailwind CSS 4

**Configuration:**
- Vite plugin integration (`@tailwindcss/vite`)
- Typography plugin for prose styling (`@tailwindcss/typography`)
- Custom fonts via `@theme` directive

### Typography System

**Custom Variable Fonts:**
- `font-sans`: Inter (weight 100-900)
- `font-serif`: Newsreader (weight 100-900)

**Defined in:** `astro.config.mjs` (font files, through the Astro fonts API) and `src/styles/fonts.css` (theme variables)

**Prose Styling:**
Custom overrides in `src/styles/prose.css` for:
- Heading line heights and margins
- Paragraph spacing
- List styling
- Code block appearance

**Usage:**

```html
<article class="prose prose-stone prose-lg">
  <!-- Markdown/MDX content here -->
</article>
```

### Color System

**Background:** `bg-stone-100` (default body background)

**Notion Block Colors:**
`parseColor()` in `src/lib/notion-parse.ts` converts them to Tailwind classes. Text uses the `-500` shade and backgrounds use `-200` (`!text-orange-500`, `!bg-orange-200`). Notion's brown maps to `stone`. The `!` makes them win over prose styles.

### Responsive Breakpoints

`src/styles/breakpoints.ts` exports `sm`, `md`, `lg`, `xl` and `xxl` as numbers, read from Tailwind's default theme. Use them for media query logic in TypeScript.

### Custom Animations

Defined in `src/styles/animations.css`:

```css
--animate-slide-down: slide-down 0.3s cubic-bezier(0.16, 1, 0.3, 1);
--animate-slide-up: slide-up 0.3s cubic-bezier(0.16, 1, 0.3, 1);
```

**Usage:**

```html
<div class="animate-slide-down">
```

---

## Common Tasks

### Adding a New Blog Post

**Option 1: Via Notion (Recommended)**
1. Add entry to Notion blog database (`NOTION_BLOG_DB_ID`)
2. Set `public` checkbox to true
3. Run `pnpm dev` or `pnpm build`
4. MDX file auto-generated in `src/content/blog/`

**Option 2: Manual MDX**
1. Create `src/content/blog/[slug].mdx`
2. Add frontmatter matching schema
3. Write content in MDX

### Adding a New Project

Same process as blog posts, but use `NOTION_PROJECTS_DB_ID` and `src/content/projects/`.

### Creating a New Page

1. Create `src/pages/[name].astro`
2. Import and use `Layout.astro`
3. Fetch Notion data at top of component (if needed)
4. Add content as children of `Layout`

**Example:**

```astro
---
import Layout from "../layouts/Layout.astro";

const title = "New Page";
const description = "Description for SEO";
---

<Layout title={title} description={description} path="/new-page">
  <h1>{title}</h1>
  <p>Page content here</p>
</Layout>
```

### Querying Notion Database

```typescript
import { queryNotionDatabase } from "../lib/notion-cms";

const results = await queryNotionDatabase(databaseId, {
  filter: {
    property: 'public',
    checkbox: { equals: true }
  },
  sorts: [
    { property: 'published', direction: 'descending' }
  ]
});
```

**Code Reference:** `src/lib/notion-cms.ts:queryNotionDatabase()`

### Fetching Notion Page Content

See [Build-Time Data Fetching](#3-build-time-data-fetching) for the pattern.

**Code Reference:** `src/lib/notion-cms.ts:getBlock()`, `src/lib/notion-cms-page.ts:getPageProperties()`, `src/lib/notion-parse.ts:parseBlocks()`

### Converting Markdown to HTML

Import `marked` from `src/lib/marked.ts`, which adds a custom task list renderer.

### Adding a New Navigation Item

Update the Notion database (`NOTION_DB_ID_PAGES`) with:
- **title:** Display text
- **path:** URL path (e.g., `/about`)
- **order:** Numeric sort order
- **public:** Must be checked for the item to appear

Navigation auto-updates on next build.

### Styling a Component

Prefer Tailwind utility classes. Use `clsx` to combine conditional classes and an incoming `className`:

```astro
<header class={clsx(isFixed ? "fixed top-3" : "mt-3", className)}>
```

### Adding Tests

Create test files in `src/lib/tests/` and run them with `pnpm test` or `pnpm coverage`.

---

## Environment Setup

### Required Environment Variables

Create `.env` file in project root. Without `NOTION_TOKEN`, Notion fetches are skipped and that content is empty:

```env
# Notion API
NOTION_TOKEN=secret_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Notion Databases
NOTION_BLOG_DB_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PROJECTS_DB_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Notion Pages
NOTION_PAGE_ID_HOME=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_HOME_INGR=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_HOME_ALLE=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_BLOG=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_PROJECTS=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_READ=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_PAGE_ID_PLACES=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Additional Databases
NOTION_DB_ID_PAGES=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_DB_ID_PLACES=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_DB_ID_KNOWLEDGE_2024=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_DB_ID_KNOWLEDGE_2025=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
NOTION_DB_ID_KNOWLEDGE_2026=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

**How to get Notion IDs:**
- Database ID: Last part of database URL (32 chars)
- Page ID: From "Copy link" → extract ID from URL
- Token: Create integration at https://www.notion.so/my-integrations

### Vercel Deployment

**Auto-deploys on:**
- Push to main branch
- Pull request preview deployments

**Environment variables:**
Configure in Vercel dashboard → Project Settings → Environment Variables

**Build settings:**
- Framework: Astro
- Build command: `pnpm build` (default)
- Output directory: `dist` (default)

---

## Git Workflow

### Branches and Commits

- **Branches:** `feature/`, `fix/` or `claude/` (auto-generated by Claude Code), then a short description, e.g. `fix/navigation-mobile-issue`
- **Commit messages:** imperative mood, concise and descriptive, e.g. "Add reading log page with Notion integration"

### Pre-commit Checks

Before committing, format with Prettier and run `pnpm test`. For major changes, also run `pnpm build`.

### Creating Pull Requests

**Template:**

```markdown
## Summary
Brief description of changes

## Changes
- Added X feature
- Fixed Y bug
- Updated Z component

## Test Plan
- [ ] Tested locally
- [ ] Verified on preview deployment
- [ ] Checked mobile responsiveness
- [ ] Validated SEO metadata
```

---

## Important Conventions

### Say Less

Keep prose short — on the page and in comments alike. A control that reads
clearly does not need a paragraph under it explaining itself, and code that
reads clearly does not need its mechanics narrated. Comment the reason for
something surprising, not the thing itself, and cut a line rather than pad it.

### File Naming

- **Components:** PascalCase (e.g., `Navigation.tsx`, `Map.tsx`)
- **Pages:** kebab-case (e.g., `index.astro`, `404.astro`)
- **Utilities:** kebab-case (e.g., `notion-client.ts`, `notion-parse.ts`)
- **Styles:** kebab-case (e.g., `global.css`, `prose.css`)

### Import Aliases

Configured in `tsconfig.json`:

```typescript
import Component from '@components/Component.astro';
import image from '@assets/image.png';
```

**Available aliases:**
- `@components/*` → `src/components/*`
- `@assets/*` → `src/assets/*`

There is no `@lib` or `@layouts` alias. Use a relative path, or `src/lib/...`, which resolves through `baseUrl`.

### Code Organization

**Within a file:**

1. Imports (external, then internal)
2. Type definitions
3. Constants
4. Main logic/component
5. Helper functions (if needed)

### Dependencies and Accessibility

- Avoid large client-side dependencies, and prefer Solid.js to React for interactive components
- Follow WCAG guidelines. Emoji in Markdown get accessible labels from the `rehype-accessible-emojis` plugin

---

## Troubleshooting

### Content Not Syncing from Notion

**Check:**
1. `.env` file has correct `NOTION_TOKEN` and database IDs
2. Notion integration has access to databases/pages
3. `public` checkbox is enabled on posts
4. Run `pnpm dev` again (pre-hook syncs content)

**Debug:**
```bash
# Run the content sync on its own
pnpm exec jiti scripts/index.ts
```

### Map Not Loading

**Check:**
1. The Notion places database returns entries with a valid `latitude` and `longitude`
2. Both Leaflet stylesheets load in `src/pages/places.astro` (the unpkg `<link>` and `src/styles/leaflet.css`)
3. Component uses `client:only="solid-js"` directive
4. Browser console for JavaScript errors

---

## Additional Resources

### Project-Specific Files

- **Content Schema:** `src/content.config.ts`
- **Notion Integration:** `src/lib/notion-*.ts`
- **Component Library:** `src/components/`
- **Test Examples:** `src/lib/tests/`

### Code References

When making changes, consult these key files:

- **Layout System:** `src/layouts/Layout.astro`
- **Notion Sync:** `src/lib/notion-download.ts`
- **Block Parsing:** `src/lib/notion-parse.ts`
- **Styling Base:** `src/styles/global.css`

---

This guide is maintained as the project evolves. When making significant architectural changes, update this document to reflect the new patterns and conventions.
