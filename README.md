# Kratom News Today

Daily briefing publication on the kratom industry. Built with Eleventy, deployed via GitHub Actions to Cloudways.

## Local development

```bash
npm ci
npm run build
npm run serve
```

## Going live

One way, and it refuses a version with no passed check (`care.py check`, in the Wright skill):

```bash
~/.claude/skills/wright/.venv/bin/python ~/.claude/skills/wright/lib/care/go_live.py --root . --task <card id>
```

It pushes `main`, which runs `.github/workflows/deploy.yml`. A push with no passed check stops before the deploy.

## Publishing workflow

`scripts/daily-publish.sh` runs every morning. Its header and `AGENTS.md` (Gotchas) describe it.

## Architecture

See `AGENTS.md`.
