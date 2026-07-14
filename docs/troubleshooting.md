# Troubleshooting

## `npm run doctor` reports a blocking requirement

Fix the item marked `FAIL` before starting a run:
- **Node.js >= 20** — upgrade Node.
- **npm** — ensure npm is on `PATH`.
- **ANTHROPIC_API_KEY** (only for `APP_BUILDER_PROVIDER=claude`) — set it in
  `.env.local`.

## A project is stuck in `blocked`

`blocked` means a limit was hit or the same failure repeated. Open the project
page — `lastError` explains why (e.g. _"Same failure repeated 3 times"_ or
_"Reached estimated cost cap"_). Adjust the limits and click **Resume**.
Completed tasks are not re-run.

## The pipeline never reaches `completed` with the real provider

With `APP_BUILDER_PROVIDER=claude` the **real** test runner executes the
generated project's suite, which requires `npm install` to have succeeded inside
the workspace. Check the workspace `app/` directory and the live logs for
install/build errors. The builder is expected to fix suite failures within the
repair loop; persistent identical failures trip the consecutive-failure guard.

## Logs stop streaming

The dashboard uses Server-Sent Events. If a proxy buffers the stream, the
15-second heartbeat keeps it open; reload the project page to re-subscribe. The
full history is always replayed on connect, so nothing is lost.

## Port already in use

Preflight reports the dev port as `WARN` if occupied; the local deployment
provider picks a different port. To free the default, stop whatever holds
`:3000`.

## "no space left on device"

Generated workspaces and the SQLite WAL can accumulate. Delete old
`workspaces/<id>/` directories you no longer need and the `data/*.sqlite-wal`
files. Deletes succeed even when writes fail.

## Reset everything (destructive)

```bash
rm -rf data workspaces
npm run db:migrate
```

This deletes all projects and generated code. Do not run it if you want to keep
prior work.

## Tests

- `npm run test` runs offline (mock provider). If the integration test fails,
  the orchestrator or a safety module regressed — read the failing assertion.
- `npm run test:e2e` needs a production build first (`npm run build`) and a
  Chromium available to Playwright. In sandboxes without the exact pinned
  browser, set `PLAYWRIGHT_CHROMIUM_PATH` to an installed Chromium binary.
