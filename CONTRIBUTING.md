# Contributing to Moedex data

1. Open a pull request that adds `data/sites/<slug>.json` (or updates an existing file).
2. Keep `slug` equal to the file name, use `https://` URLs, and set `checkedAt` to today.
3. Write your own `blurb` (80+ characters). Do not copy text from the site.
4. Run `node scripts/validate-data.mjs` locally (or let `validate.yml` run).
5. Set `linkType` to `"nofollow"` (normal link, default), `"dofollow"` (paid link) or `"sponsored"` (paid link).

Moderators set the link type of an issue with labels:

- Add the label `dofollow` or `sponsored` for a paid link.
- Add the label `nofollow` for a normal link (default).
- No label means `nofollow`.
- Add the link type label before `approved`.
- To change a published site, use the "Set site link type" workflow.

Example entry:

```json
{
  "slug": "example-stream",
  "name": "Example Stream",
  "url": "https://example.com/",
  "category": "anime-streaming",
  "rank": 9,
  "tags": ["soft-sub"],
  "blurb": "At least 80 characters of unique description in your own words, not copied from the site.",
  "languages": ["en"],
  "linkType": "nofollow",
  "checkedAt": "2026-12-15",
  "addedAt": "2026-12-15"
}
```

Reports (dead link, wrong info): open an issue with the `report` label, or use the form on moedex.moe.
