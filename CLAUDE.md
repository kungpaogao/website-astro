# CLAUDE.md - AI Assistant Guide

## Project Overview

**Website:** https://www.andrewgao.org/
**Framework:** Astro 6
**Package Manager:** pnpm (with shamefully-hoist=true)
**Node Version:** Uses modern ES modules (type: "module")
**Deployment:** Vercel

---

## Development Workflows

### Pre-Build Hooks

Both `pnpm dev` and `pnpm build` run `jiti scripts/index.ts` first, which:
1. Syncs blog posts from Notion (`NOTION_BLOG_DB_ID`)
2. Syncs project entries from Notion (`NOTION_PROJECTS_DB_ID`)
3. Downloads assets locally
4. Generates MDX files with YAML frontmatter in `src/content/`

Before that, it downloads ABC Areal and ABC Areal Mono from the private repo `kungpaogao/fonts`, unless the files are already in `src/assets/fonts/`. The license does not allow them in this public repo, so never commit them. Without the files and `FONTS_TOKEN`, the build stops.

---

## Content Management

### Notion as CMS

This project uses **Notion databases as a headless CMS**. Content is synced at build time and converted to local MDX files.

The database and page IDs come from environment variables, listed in [Environment Setup](#environment-setup).

#### Content Sync Process

1. **Query:** `queryNotionDatabase()` fetches all pages where `public: true`
2. **Parse:** `getBlock()` fetches blocks and one level of children, and `parseBlocks()` converts them to Markdown
3. **Assets:** Images downloaded to `src/assets/`, other media to `public/assets/`
4. **Write:** MDX file created at `src/content/[collection]/[id].mdx`
5. **Incremental:** Only updates if `lastEditedTime` changed

**Code Reference:** `src/lib/notion-download.ts:downloadPostsAsMdx()`

### Notion Block Conversion

Callouts render as code blocks. Nested children of toggles do not render correctly.

---

## Architecture Patterns

### Multi-Framework Strategy

- **Astro:** Layouts, routing, static content, and images (`<Image />` from `astro:assets`)
- **Solid.js:** Interactive components (map, bridge, dapple, minesweeper, morse), loaded with `client:only="solid-js"`
- **React:** Only supports Satori. The integration's `include` in `astro.config.mjs` covers `satori.tsx` and nothing else

---

## Component Guidelines

### Layout.astro Props

Content goes in the default slot. The named slots are `head` (extra `<head>` tags) and `main-p-0` (content without the page padding). Astro drops content sent to any other slot name.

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

### Map Component (Solid.js)

**Data source:** the Notion places database (`NOTION_DB_ID_PLACES`), queried in `src/pages/places.astro`. `src/lib/places.ts` is a separate script that scrapes Google Maps into `public/places.json` and copies new places to Notion.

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
  "a better contract". When they all agree it reports `closing` (the last bid your
  side made, usually partner's) and `combinedHcp` instead of implying a mistake.
- **Board codes are versioned.** `share.ts` writes a version nibble and indexes
  cards by their position in the legal move list, so any change to `legalPlays`
  ordering or to the field layout must bump `VERSION` or old links will decode
  to the wrong board.
- **A board goes on screen whole.** The review reads several signals at once —
  the analysis, the record the replay walks, the board itself — and a replay
  handed one board's cards with another's contract throws on the first card it
  cannot play. `startBoard`, `openBoardCode` and the end of `reviewBoard`
  therefore write their signals inside Solid's `batch`, so no render ever sees
  half of one board and half of the next.

### Replay and history

The review is not the end of a board. `Replay.tsx` walks the trace one card at a
time — the four hands as a bridge diagram, the trick in the middle of it, and the
play review's note on a card shown as that card comes up. It works from the same
`BoardRecord` the share link carries, so a board someone sent you replays exactly
like one you played.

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

## Morse Code

`/morse` teaches Morse code by sound with the Koch method. Learn mode plays a
character and the player picks it. It starts with K and M, and adds one
character at 18 right of the last 20. Review mode has flash cards.

`src/lib/morse-lessons.ts` holds the order, the unlock rule and the saved
progress. `src/lib/morse.ts` holds the codes and the flash card queue.

- **Sounds stay at 20 words per minute.** A beginner can count the dots and
  dashes of a slower sound, and then has to learn the character again at speed.
- **Learn mode hides the code until the answer**, for the same reason.
- **The same character can come twice in a row.** Otherwise the first lesson
  would only alternate between K and M.

---

## Styling Conventions

### Color System

**Background:** `bg-stone-100` (default body background)

**Notion Block Colors:**
`parseColor()` in `src/lib/notion-parse.ts` converts them to Tailwind classes. Text uses the `-500` shade and backgrounds use `-200` (`!text-orange-500`, `!bg-orange-200`). Notion's brown maps to `stone`. The `!` makes them win over prose styles.

---

## Common Tasks

### Converting Markdown to HTML

Import `marked` from the `marked` package.

### Adding a New Navigation Item

Update the Notion database (`NOTION_DB_ID_PAGES`) with:
- **title:** Display text
- **path:** URL path (e.g., `/about`)
- **order:** Numeric sort order
- **public:** Must be checked for the item to appear

Navigation auto-updates on next build.

---

## Environment Setup

### Required Environment Variables

Create `.env` file in project root. Without `NOTION_TOKEN`, Notion fetches are skipped and that content is empty:

```env
# Read-only GitHub token for kungpaogao/fonts
FONTS_TOKEN=github_pat_xxxxxxxx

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

---

This guide is maintained as the project evolves. When making significant architectural changes, update this document to reflect the new patterns and conventions.
