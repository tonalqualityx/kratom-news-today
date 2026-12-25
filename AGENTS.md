# kratom-news-today

Follows the Bedrock conventions: `~/.claude/skills/wright/references/bedrock-conventions.md`. This file lists only what differs.

## Stack

- Eleventy 3 (Nunjucks, markdown-it), esbuild minifies and hashes CSS and JS at build (config in `.eleventy.js`)
- Host: Cloudways, deployed by GitHub Actions rsync (not Cloudflare Pages)
- Pages project: none
- Live domain: kratomnewstoday.com
- Preview host: none (no staging branch)
- Git prod branch: main
- Beyond the base stack: Klaviyo newsletter (`_data/klaviyo.json`), the Herald daily publish (`scripts/daily-publish.sh`), per-briefing OG images (`scripts/generate-og-image.js`), a search index (`scripts/build-search-index.js`)

## Layout

- `content/briefings/`: the daily briefings. Herald researches and triages; each story is written and reviewed through Troubador (client folder `/home/mike/Documents/Troubador/clients/kratom-news-today/`, one post folder per briefing). See `content/AGENTS.md` before editing here.
- `content/reports/` and `content/industry-perspective/`: hand-published reports and interviews. `content/opinions/` holds only `content/opinions/opinions.json`.
- `src/`: pages, beat pages, feeds, sitemaps and `src/assets` (copied to /assets).
- `_includes/organisms/`: header and footer. `_includes/layouts/`: one layout per page type, reached through the aliases in `.eleventy.js`.
- `_includes/components/`: article parts and the ad slots (files named ad-*).
- `drafts/`: Herald output. Ignored by git and the build, except `drafts/failed/`.
- `research.md`, `voice.md`, `rules.md`, `options.md`: Herald's four config files at the repo root. Editorial rules live in `rules.md`; the build ignores all four.
- `agent-docs/`: older notes. Ignore, see Gotchas.

## Commands

```
npm ci
npm run build
npm run serve
npm run validate
```

`npm run validate` checks every briefing's frontmatter, slug and title length (CI runs it before the build). Tests for the publish script's deploy guards: `bash scripts/test-deploy-guards.sh`.

A push to `main` builds and deploys through `.github/workflows/deploy.yml`: validate, OG images, build, search index, rsync, then Varnish and Cloudflare purges. It also rebuilds daily at 15:00 UTC because the news sitemap is date-windowed. Nothing deploys from any other branch.

## Gotchas

- The daily publish cron (8am ET) runs `scripts/daily-publish.sh` inside the main checkout at `/home/mike/Documents/kratom-news-today`, then commits and pushes to `main`. Do not leave that checkout on another branch or with half-finished edits; work in a worktree.
- The daily publish reports each run and briefing (stage and faults) to Citadel's `/content` screen through `~/.claude/tools/content-feed/report.py`; a report never stops the run, and reports are off under `KNT_NO_PUBLISH`.
- `KNT_NO_PUBLISH=1 bash scripts/daily-publish.sh` is a full test run (research, triage, Troubador writing and review) that writes nothing to the repo, commits nothing and sends nothing; it logs to its own `knt-herald-test-*.log`.
- A push to `main` is a live deploy. Briefings must pass `npm run validate` first; a title over 80 characters fails for briefings dated 2026-11-08 or later.
- Every briefing's `slug` must match its filename minus the date prefix.
- `content/industry-perspective/` stays out of every news collection, news feed and news beat tag (`scripts/validate.js` checks the tags). `scripts/build-preview.sh <abs dir>` builds a private, noindex preview that also renders drafts there.
- Per `rules.md`: no em dashes and no links from editorial text to commercial pages, including the publisher's own. Check before hand-editing any content.
- A briefing edit that changes the story gets an update note: `{% update date="..." %}text{% endupdate %}`, plus `date_modified` in the frontmatter.
- `src/assets/styles.css` and the files in `src/assets/js/` are bundled and hashed by `.eleventy.js` (`ASSET_ENTRIES`). A new top-level CSS or JS file must be added there or it is not emitted under a hashed name.
- Pages carry their CSS inline: `lib/page-css.js` swaps the stylesheet link for the rules whose classes are on the page or named in a script that page loads. A class added any other way loses its styles. Test: `node scripts/test-page-css.js`.
- The search data gives the publisher's street address only on a page with `shows_publisher_address: true` in its frontmatter; set it when the page shows the address.
- Outbound herbapumps.com links get their `utm_*` parameters from `lib/utm-links.js` at build time; hand-written ones are replaced.
- The `adImg` shortcode in `.eleventy.js` is synchronous on purpose. Nunjucks does not keep output order for an async shortcode inside a for loop or an include, so an async one moves the in-feed ad out of the briefing list. Keep shortcodes used in templates synchronous.
- Cache rules (`_site/.htaccess`) are written by `.eleventy.js` at build, not kept as a file in the repo.
- `agent-docs/` is build history, written before the rollout. `agent-docs/publishing-workflow.md`, `agent-docs/editorial-rules.md`, `agent-docs/seo-spec.md` and `agent-docs/site-overview.md` still describe the process, rules and purpose and can be read for background. `agent-docs/build-process.md`, `agent-docs/templates.md`, `agent-docs/components.md`, `agent-docs/knt-prelaunch-checklist.md` and `agent-docs/deploy-liveness-gate-plan.md` are history: their file trees and layout paths predate the move to the organisms folder. `agent-docs/research/` holds one-off research files.

## Differs from master

- C2: input is the repo root, because the Herald publish writes to `content/` at the root
- C8: the stylesheet and images sit in `src/assets` outside css and img folders, because moving them would change public addresses
- C9: the newsletter signup posts to Klaviyo (`src/assets/js/newsletter.js`), not through a forms.json contract
