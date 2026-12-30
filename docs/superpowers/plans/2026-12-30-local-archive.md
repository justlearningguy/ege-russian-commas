# Local archive implementation plan

> For agentic workers use superpowers:subagent-driven-development. Track tasks below.

**Goal** Preserve attempts through service failures and reloads.

**Architecture** Mirror application keys in IndexedDB before mounting React. Merge history by UID and append detailed checks separately. Keep the existing cloud protocol.

**Tech stack** TypeScript, React, IndexedDB, Node tests.

**Spec** [Local archive](../../adr/0002-local-archive.md)

## Global constraints
Local website only. Isolate profiles. No new remote collection of raw input.

## Review focus
Missing cache, interrupted migration, concurrent writes, quota failure, server rollback.

### 1. Capture
- [x] Test normal, unknown, second and mini checks in src/tests, observe missing events.
- [x] Wire Trainer, Game, Vocabulary and ProofCard to recordCheck(profile:string, detail:CheckDetail) in src/sync/checks.ts.
- [x] Run new tests and check that corrections do not count as first answers.

### 2. Recovery
- [x] Reproduce reset, duplicate and corrupt remote responses in src/tests/sync.test.mjs.
- [x] Protect src/sync/replica.ts and useProgress.ts from rollback and conflicting IDs.
- [x] Run node --test src/tests/sync.test.mjs.

### 3. Archive
- [x] Exercise first launch, repeat migration, interleaved tabs, storage failure and deleted cache in a browser.
- [x] Add src/sync/archive.ts with prepareArchive():Promise<void>, mirror(key:string,value:unknown) and appendCheck(profile:string,detail:unknown). Connect main.tsx and engine/storage.ts, handle legacy ownership and surface errors.
- [x] Recheck recovery with IndexedDB and localStorage independently unavailable. Run pnpm test and pnpm build. Review diff locally.
