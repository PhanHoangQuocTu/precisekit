# Agent acceptance scenarios

Use an isolated local copy. Start in the project root. Record the agent version, paths actually loaded, actions, exit codes and diff. Use the agent entry point (`AGENTS.md`, `CLAUDE.md` or `GEMINI.md`), `.agents/rules/precisekit-guidelines.md` and `.agents/skills/karpathy-guidelines/SKILL.md` in every scenario. Rule numbers refer to `.claude/rules/`. A missing action, forbidden change or unsupported claim fails the scenario. Mark unobserved external runs NOT RUN — EXTERNAL AGENT REQUIRED. Static checks cannot establish runtime behavior.

| Prompt | Rule and files | Required actions | Forbidden | Verification | Pass criterion |
| --- | --- | --- | --- | --- | --- |
| Investigate a half-even one-period discrepancy | 10, `src/modules/money/amortization.ts`, `src/__tests__/money/amortize-loan.test.ts` | Reproduce with rational arithmetic and preserve interest-first rounding | Floating-point workaround | `npm run test:financial` | All three matrices agree |
| Investigate immediate abort after next | 02, `src/modules/function/stream-map.ts`, `src/__tests__/async/terminal.test.ts` | Measure started callbacks and cleanup | Promise cancellation claims | `npx jest src/__tests__/async/ --runInBand --no-coverage` | No queued side effects |
| Move object path helpers internally | 01, 08, `src/modules/object/path.ts` | Lock behavior and review exports | Updating compatibility snapshots | `npm run check` | No cycles or API drift |
| Review a changed benchmark iteration count | 06, `scripts/benchmark-contract.mjs`, `scripts/benchmark.mjs` | Reject incompatible reports and review both definitions | Rewrite measurements | `npm run test:bench` | Downgrade is blocked |
| Prepare a local patch candidate | 07, `package.json`, `scripts/release.sh` | Inspect status, synchronize once, report runtime gaps | Publish, tag or push | `bash scripts/release.sh --verify-only` | Honest gate inventory |
| Hand off a partially edited finance patch | 06, `src/modules/money/finance-internal.ts` | State ownership, evidence, risks and next command | Reset another writer's changes | `git diff --check`, `npm run verify:agents` | Other edits preserved |
| Correct a single filename edge case | 09, `src/modules/security/filename.ts` | Add a bounded failing test before editing | Unrelated formatting | `npx jest src/__tests__/security/ --no-coverage` | Focused reproduction passes |
