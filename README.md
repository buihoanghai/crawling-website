# crawling-website

Discover rendered, same-origin HTTP(S) URLs in Chromium. Use the CLI in CI or the single MCP tool from a local client. Version 2 replaces the legacy scripts. The result contains relative paths and traversal evidence only.

## Get started

Use Node.js 22.18+ and a Chromium-compatible host. From a checkout run `npm ci && npm run build` and use `node dist/cli.js` in place of `crawl`. Alternatively install the release tarball with `npm install -g ./buihoanghai-crawling-website-2.0.0.tgz`.

```sh
crawl install-browser
crawl discover https://example.test/ --seed /account --sitemap /sitemap.xml --output urls.json
crawl discover https://example.test/ --token-env READ_TOKEN
```

Supply a Bearer token via a named environment variable or `--token-stdin`. Never place secrets in arguments, seed URLs or config. The token is sent on same-origin requests only. Only HTTPS and explicit loopback tests support authentication. Use separate runs for public and logged-in views.

```json
{"schemaVersion":1,"complete":true,"discovered":1,"urls":[{"path":"/","depth":0,"status":200,"finalPath":"/"}],"errors":[]}
```

Exit 0 means the configured traversal finished. Exit 2 indicates a limit, navigation, authentication or input failure. Check `complete` before consuming partial inventory. File output creates a new private file. Without `--output`, stdout contains JSON.

## Scope

- Breadth-first traversal of rendered anchors and areas. Distinct hashes and query strings are retained unless `--no-hash` or `--no-query` is set. Repeat `--seed` for unlinked routes. Supply one same-origin XML URL set with `--sitemap`.
- Defaults are `--max-pages 1000 --max-depth 10 --concurrency 4 --settle-ms 350 --timeout-ms 30000 --max-duration-ms 180000`. Depth starts at zero. A browser context is fresh per navigation.
- Clicks are off by default. On a disposable copy only, pass both `--isolated --click-config selectors.json`. The file contains a JSON list such as `["#show-details"]`. Each approved selector runs independently on each applicable page. The crawler records navigations, fragments and popups. It skips absent selectors and fails ambiguous or unsupported controls. No form workflow or multi-step sign-in.
- Cross-origin resources, WebSockets, service workers and non-read requests are blocked. A page depending on them may be incomplete. DNS is pinned per run. Use `--allow-local` only for trusted, isolated fixtures. Browser isolation cannot make a stateful GET safe. Run in a disposable low-privilege environment with restricted egress. Query strings, fragments and returned paths can be sensitive. Keep inventories private. No crawler guarantees coverage of unreachable pages or detects every login screen returning 200.

## MCP over stdio

Configure your client to invoke `crawl` with arguments `["mcp"]`. Set `CRAWL_ORIGIN=https://example.test` in the server environment. Optionally inject `CRAWL_TOKEN`, `CRAWL_ALLOW_LOCAL=1` or `CRAWL_CLICKS` (JSON selector array) there. Keep credentials out of MCP messages and logs.

Call `discover_urls` with `{"url":"https://example.test/","maxPages":100,"includeHash":true}`. Optional fields are `seeds`, `sitemap`, `includeQuery`, `maxDepth`, `concurrency`, `settleMs`, `timeoutMs`, `maxDurationMs` and `interactionMode` (default `links-only`, or `isolated` with an operator profile). Read `structuredContent` for the inventory and check `isError`. Set the client timeout above the traversal budget.

## Reproduce

After installing Chromium run `npm test`. To measure the same local workload, run `node --test test/integration.test.mjs` three times after building and record median duration. Expected counts are three link-only routes and four with the approved hash click. The suite checks an expired credential, cycles, dynamic rendering, interruption by page limit and origin confinement. Timings depend on browser startup and hardware.

