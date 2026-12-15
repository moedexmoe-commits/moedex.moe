# Moedex

Moedex is a fast directory of useful websites — streaming, reading, music, games, software,
learning, news, reference, design, AI tools, shopping and communities. Every entry is checked and
ranked by the Moedex team.

This repository holds the directory data and the GitHub Actions that keep it fresh.

## Layout

```
data/sites/<slug>.json     one file per listed site
data/categories.json       categories
data/votes.json            vote counts (POST /api/vote commits here)
data/link-state.json       consecutive link-check failures per site
data/link-skip.json        slugs or hosts the link checker must skip
icons/<slug>.webp          site icons (auto-fetched from favicons)
.github/workflows/         link check, icon fetch, issue drafts, validation
scripts/                   dependency-free Node 22 scripts
```

## Automation

| Workflow | Trigger | What it does |
|---|---|---|
| `validate.yml` | PR / push | Validates every site, category and vote entry |
| `link-check.yml` | Daily + manual | Checks all URLs, marks dead after 7 daily failures, commits status |
| `fetch-icons.yml` | Push to sites / manual | Fetches favicons into `icons/` |
| `issue-to-site.yml` | `approved` label on an `add` issue | Creates a draft site JSON + pull request |

Optional: enable **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**
for `issue-to-site.yml`. Add a `DISCORD_WEBHOOK_URL` secret for failure alerts.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Add or edit one file in `data/sites/` and open a PR.
The validation workflow must pass before merge.

## Website

The directory is published at [moedex.moe](https://moedex.moe).
