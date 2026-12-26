# content

`content/briefings/` is written by the Herald daily publish (`scripts/daily-publish.sh`, every morning). It copies each reviewed story here in a private copy of the site, runs the update check and goes live, committing as `publish: <title>`. A hand edit goes live the same way: `care.py plan`, commit, `care.py check`, `go_live.py` (root `AGENTS.md`, Commands). Do not rename, reorder or bulk-edit these files: slugs are public addresses and `scripts/validate.js` ties each slug to its filename.

The writing rules are in `rules.md` and `voice.md` at the repo root. Read them before touching any article text.

`content/reports/` and `content/industry-perspective/` are published by hand, not by the job.
