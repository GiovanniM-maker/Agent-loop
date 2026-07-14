# Adding project templates

The MVP reliably supports **one** template: a Next.js + TypeScript + Tailwind
app with Vitest and Playwright. The design keeps room for more.

## Where the template lives

`src/lib/scaffold.ts` builds the generated app. `generatedAppFiles(plan)`
returns a list of `{ rel, content }` files written under
`workspaces/<id>/app/`. It only writes files — installing deps and running the
suite is the orchestrator's job via the test runner.

## Steps to add a template

1. **Define a template id** and a generator function that returns
   `TemplateFile[]` (mirror `generatedAppFiles`). Include, at minimum:
   - a `package.json` with `typecheck`, `lint`, `test`, `build` (and ideally
     `test:e2e`) scripts — the real test runner only runs scripts that exist;
   - a trivial passing unit test so `npm run test` is green on a fresh scaffold;
   - a smoke E2E if the stack has a UI.
2. **Select the template**. Add a `template` field to `CreateProjectInput`
   (`src/domain/types.ts`) and pass it to `scaffoldWorkspace`. Branch on it to
   pick the right generator.
3. **Teach the Planner** about the stack. The planner prompt/architecture should
   emit a `stack` the builder can honor; add the template's constraints to the
   prompt in `ClaudeAgentSdkProvider.runPlanner`.
4. **Keep the suite contract**. The `TestRunner` looks for
   `typecheck/lint/test/build` scripts (`SUITE_COMMANDS`). If your stack uses
   different commands, extend `SUITE_COMMANDS` and `availableScripts` rather than
   hard-coding per-template logic elsewhere.
5. **Add a test**. Extend the integration test to scaffold and drive the new
   template with the mock provider.

## Guidelines

- Do **not** try to support arbitrary languages/frameworks at once. Add one
  well-tested template at a time.
- Never write template files outside the workspace — always go through
  `safeResolve`.
- Prefer fully-local stacks (SQLite) for the default; make cloud services
  (Supabase, hosted DBs) opt-in and approval-gated.
