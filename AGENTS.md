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

`npm run build` makes the whole site: share images, pages, search index. `npm run validate` checks every briefing's frontmatter, slug and title length (CI runs it before the build). Tests for the daily job: `bash scripts/test-publish-gate.sh` (which stories go out) and `bash scripts/test-deploy-guards.sh` (deploy watch and email).

Go live one way. It refuses a version with no passed `care.py check` (Wright skill, `references/close-out-audit.md`), then pushes `main`:

```
~/.claude/skills/wright/.venv/bin/python ~/.claude/skills/wright/lib/care/go_live.py --root . --task <card id>
```

The push runs `.github/workflows/deploy.yml`: validate, `npm run build`, `scripts/care_gate.py verify` (stops the deploy when these exact files have no passed check) and `stamp` (writes which version is live to kratomnewstoday.com/build.json), rsync, then Varnish and Cloudflare purges. It also rebuilds daily at 15:00 UTC because the news sitemap is date-windowed; that is the same checked version. Nothing deploys from any other branch. `scripts/care_gate.py` is a copy of the Wright master; never edit it here.

## Gotchas

- The daily publish cron runs `scripts/daily-publish.sh` from the main checkout at `/home/mike/Documents/kratom-news-today` every morning (`crontab -l` has the time). The agent only writes and reviews. The script then makes a private copy of the site in `/tmp/knt-site-*`, plans and checks the stories there (job name `knt-daily-publish`), and goes live from it. A story the check names is held back in `drafts/failed/` and the others go out; a failure on no story of its own publishes nothing. The run starts with a pull; when that brings a newer `scripts/daily-publish.sh`, the script starts that version once. Do not leave the main checkout on another branch or with half-finished edits; work in a worktree.
- `KNT_REPO_DIR`, `KNT_POSTS_DIR` and `KNT_LIB_ONLY=1` let the publishing half run against a throwaway clone; `scripts/test-publish-gate.sh` shows how.
- The daily publish reports each run and briefing (stage and faults) to Citadel's `/content` screen through `~/.claude/tools/content-feed/report.py`; a report never stops the run, and reports are off under `KNT_NO_PUBLISH`.
- `KNT_NO_PUBLISH=1 bash scripts/daily-publish.sh` is a full test run (research, triage, Troubador writing and review) that writes nothing to the repo, commits nothing and sends nothing; it logs to its own `knt-herald-test-*.log`.
- A push to `main` is a live deploy. Briefings must pass `npm run validate` first; a title over 80 characters fails for briefings dated 2026-11-08 or later.
- Every briefing's `slug` must match its filename minus the date prefix.
- `content/industry-perspective/` stays out of every news collection, news feed and news beat tag (`scripts/validate.js` checks the tags). `scripts/build-preview.sh <abs dir>` builds a private, noindex preview that also renders drafts there.
- Per `rules.md`: no em dashes and no links from editorial text to commercial pages, including the publisher's own. Check before hand-editing any content.
- A briefing edit that changes the story gets an update note: `{% update "Month D, YYYY" %}text{% endupdate %}`, plus `date_modified` in the frontmatter.
- `src/assets/styles.css` and the files in `src/assets/js/` are bundled and hashed by `.eleventy.js` (`ASSET_ENTRIES`). A new top-level CSS or JS file must be added there or it is not emitted under a hashed name.
- The browser tab title is the story title plus the site name, 80 characters at most (`lib/page-title.js`). A story dated 2026-12-27 or later leaves the site name off when both do not fit.
- A source page that is gone, with no moved page, reprint or archive copy to link to: in `sources`, replace `url` with `url_removed: "<date>"` (the page then shows the title as plain text) and take the link off the words in the body.
- `lib/pdf-links.js` makes every link to a PDF open in a new tab and say so. Do not add that by hand.
- Values in search data go through the `json` filter (`{{ title | json | safe }}`), never inside typed quotes, or quotes and apostrophes reach search engines as HTML codes.
- The shop ad's photo has an empty description on purpose (`_includes/components/ad-header.njk` and the other `ad-` files): the ad's words and logo say it. Words added to an ad change the text of every page, and the update check then re-reads every link on the site.
- In listings, the topic label sits before each story's title, and the topic link on a story is a `<nav>`. Moving either makes the update check re-read hundreds of links every day.
- Pages carry their CSS inline: `lib/page-css.js` swaps the stylesheet link for the rules whose classes are on the page or named in a script that page loads. A class added any other way loses its styles. Test: `node scripts/test-page-css.js`.
- The search data gives the publisher's street address only on a page with `shows_publisher_address: true` in its frontmatter; set it when the page shows the address.
- A story that fills a list past its last page makes a new numbered page. The daily job names it in the update check's plan (`scripts/listing-pages.js`, page sizes read from each list's template) and `src/sitemap.njk` lists every numbered page; a new list or page size goes in both. A listing page shows the shop ad once it holds five stories; the job names a page that gets there in the plan too (`--with-feed-ad`, read from the list's layout).
- Outbound herbapumps.com links get their `utm_*` parameters from `lib/utm-links.js` at build time; hand-written ones are replaced.
- The `adImg` shortcode in `.eleventy.js` is synchronous on purpose. Nunjucks does not keep output order for an async shortcode inside a for loop or an include, so an async one moves the in-feed ad out of the briefing list. Keep shortcodes used in templates synchronous.
- Cache rules (`_site/.htaccess`) are written by `.eleventy.js` at build, not kept as a file in the repo.
- `agent-docs/` is build history, written before the rollout. `agent-docs/publishing-workflow.md`, `agent-docs/editorial-rules.md`, `agent-docs/seo-spec.md` and `agent-docs/site-overview.md` still describe the process, rules and purpose and can be read for background. `agent-docs/build-process.md`, `agent-docs/templates.md`, `agent-docs/components.md`, `agent-docs/knt-prelaunch-checklist.md` and `agent-docs/deploy-liveness-gate-plan.md` are history: their file trees and layout paths predate the move to the organisms folder. `agent-docs/research/` holds one-off research files.

## Differs from master

- C2: input is the repo root, because the Herald publish writes to `content/` at the root
- C8: the stylesheet and images sit in `src/assets` outside css and img folders, because moving them would change public addresses
- C9: the newsletter signup posts to Klaviyo (`src/assets/js/newsletter.js`), not through a forms.json contract
