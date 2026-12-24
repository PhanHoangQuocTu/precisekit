---
name: karpathy-guidelines
description: >-
  PreciseKit-tailored behavioral guidelines adapted from Andrej Karpathy's LLM coding principles.
  Activate when fixing bugs, refactoring modules, adding tests, or reviewing diffs in this repository
  to enforce assumption checking, minimal complexity, surgical diffs, and verifiable red/green execution.
license: MIT
---

# PreciseKit Karpathy Engineering Guidelines

Adapted for `@fatdevcon/precisekit` from Andrej Karpathy's observations and `https://github.com/multica-ai/andrej-karpathy-skills` (commit `2c606141936f1eeef17fa3043a72095b4765b9c2`, MIT). Read `.agents/rules/precisekit-guidelines.md` for the full module map, verification commands, and handoff rules.

## Apply These Four Rules on Every Change

1. **Think before coding:**
   - Read the target module, its subpath barrel, and its domain tests under `src/__tests__/<domain>/` before editing.
   - Surface assumptions explicitly whenever rounding modes, error codes (`ERR_*`), public TypeScript signatures, or SemVer compatibility could be affected.
2. **Simplicity first:**
   - Reuse existing internal primitives (`src/utils/decimal.ts`, `src/utils/numeric.ts`, `src/utils/errors.ts`, `src/utils/validate.ts`).
   - Do not add speculative abstractions, runtime dependencies, or extra flags not requested by the task.
3. **Surgical changes:**
   - Keep `git diff` strictly scoped to the request. Preserve caller immutability, user edits, and existing style.
   - Clean up only imports or helpers orphaned by your own changes.
4. **Goal-driven verification:**
   - Write a failing regression test first (Red), apply the smallest correct fix (Green), refactor cleanly, and verify with focused domain tests followed by `npm run check`.
   - Self-review the entire `git diff` for edge cases, cleanup leaks, ReDoS/prototype hazards, and stale docs before reporting done.
