# Glot Studio extensions registry

The reviewed extensions the Studio offers (Glot Extension API 1.0, draft 0.1:
[tradeglot/glot-extension-api](https://github.com/tradeglot/glot-extension-api)). Each folder holds
one extension: `glot-extension.toml`, its `main` module (plain ES module JavaScript) and data files.

- Publishing is a pull request here; TradeGlot reviews the code and the permissions before merging.
- `node scripts/build-extensions.mjs` checks every manifest and writes
  `apps/web/public/extensions/` (files per version plus `index.json` with a SHA-256 for every file).
  CI runs it with `--check` and fails when the output is stale. The Studio refuses files whose hash
  does not match.
- To revoke an extension, add its id to `revoked.json`; the Studio then turns it off for everyone.
- No extension can place, change or cancel orders, read broker accounts or credentials, or deploy
  a strategy: the API has no such call.
