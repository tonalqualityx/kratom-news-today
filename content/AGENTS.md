# content

`content/briefings/` is written by the Herald daily publish (`scripts/daily-publish.sh`, 8am ET). It moves each validated draft here, commits as `publish: <title>` and pushes to `main`. Do not rename, reorder or bulk-edit these files: slugs are public addresses and `scripts/validate.js` ties each slug to its filename.

The writing rules are in `rules.md` and `voice.md` at the repo root. Read them before touching any article text.

`content/reports/` and `content/industry-perspective/` are published by hand, not by the job.
