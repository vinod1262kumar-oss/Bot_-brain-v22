# Bot_ brain — Firestore Migration Status (Option C: Deferred)

**Status:** Deferred (approved Option C)
**Recorded:** 2026-12-21
**Target Firebase Project:** `zesty-coda-k01dl`
**Target Firestore Database ID:** `ai-studio-a1a4d2f2-6e65-4b32-a5ef-147c49a02e85`
**Target Storage Bucket:** `zesty-coda-k01dl.firebasestorage.app`

---

## Decision Summary

Migration of authoritative student progression data from container-local `.data/` storage to Firebase Firestore via `firebase-admin` (and uploaded files to Firebase Storage) is **deferred until Bot_ brain runs on Cloud Run within Firebase project `zesty-coda-k01dl` with native Application Default Credentials (ADC) verified for Firestore access**.

No `firebase-admin` dependency, service-account credentials, or `firestore.rules` changes have been added. All existing student records in `.data/` are preserved untouched.

---

## Why Migration Was Deferred

In the current sandbox runtime:
- **Active runtime service account:** `ais-sandbox@ais-asia-east1-45b358fef164437.iam.gserviceaccount.com` (external AI Studio sandbox project, not `zesty-coda-k01dl`).
- **Firestore access check:** `403 PERMISSION_DENIED` on both database metadata and document reads for `zesty-coda-k01dl` / `ai-studio-a1a4d2f2-6e65-4b32-a5ef-147c49a02e85`.
- **Storage bucket check:** `404` (`The specified bucket does not exist.`) for `zesty-coda-k01dl.firebasestorage.app`.

---

## Current Deployment Architecture

- **Frontend:** React 19 + Vite 8 + TypeScript 7 + Tailwind CSS v4 (served by Express via Vite middleware in dev on port `3000`).
- **Backend:** Express server in `server.ts` (`npm run dev` runs `tsx server.ts`; `npm run start` runs `node server.ts`).
- **Authentication:** Client-side Firebase Authentication (`firebase` v13.5.1, Google Sign-In); server verifies Firebase ID tokens using `jose` JWKS verification against `firebase-applet-config.json` (`projectId: "zesty-coda-k01dl"`).
- **AI Integration:** Server-side `@google/genai` using `GEMINI_API_KEY` environment variable.
- **Browser-facing Firestore data (client SDK under `firestore.rules`):**
  - User profiles (`users/{uid}`)
  - AI Tutor conversations & messages (`users/{uid}/conversations/{id}/messages`)
  - Activity logs (`users/{uid}/activities`)
  - Study material metadata records
  - Note: `firestore.rules` Action 2 currently permits bounded client delta updates (`totalXp <= +200`, `coins <= +100`), though the frontend no longer mutates `totalXp` or `coins`.
- **Server-authoritative progression data (container-local JSON):**
  - Path: `.data/xp/<uid>.json` (`XP_BASE_DIR` in `server.ts`)
  - Stores: `totalXp`, `coins`, `awardedKeys`, `transactions`, `coinTransactions`, `completedTopics`, `quizzes`, `dailyCounts`, `challengeClaims`, `studyTimeByDate`, `studySessionsCount`, `lastHeartbeatMs`, `selectedHeroId`, `heroEvolutions`, `evolutionHistory`, `weeklyChallengeSubjects`.
  - Current inventory (preserved untouched): `1` file (`UC5DGIOGaCO7QaGM1H2Y2DWBCdG2.json`, `5,028 bytes`).
- **Uploaded study material binaries (container-local filesystem):**
  - Path: `.data/materials/<uid>/...` (`MATERIALS_BASE_DIR` in `server.ts`)
  - Current inventory: directory not yet created (`0` uploaded files).

---

## Active Bug Fixes Preserved

1. **Bug 1 — Challenge subject validation (`server.ts`):** Strict allowlist (`APPROVED_CHALLENGE_SUBJECTS`) plus server-verified ledger subjects; invalid/fabricated subjects return `400`; weekly subject slots lock via `weeklyChallengeSubjects` on claim.
2. **Bug 2 — Challenge completion double-counting (`server.ts`):** Shared `countCompletedChallenges(ledger)` deduplicates by stable challenge keys in both `getHeroProgressMetrics()` and `buildAnalyticsSummary()`.
3. **Bug 3 — Dashboard & AI Tutor coin divergence (`DashboardPage.tsx`, `TutorPage.tsx`, `App.tsx`, `server.ts`):** Dashboard renders authoritative `serverCoins`; AI Tutor removed hardcoded `coinReward = 5` and direct Firestore `coins`/`totalXp` mutations; client streak updates leave `totalXp`/`coins` untouched.

---

## Requirements to Resume Migration Later

Before beginning Phases 3–6 (Admin SDK install, ledger migration, `firestore.rules` lockdown, Storage migration), confirm all of the following:

1. **Target runtime:** Bot_ brain is deployed to Cloud Run inside GCP/Firebase project `zesty-coda-k01dl` (not the external sandbox project).
2. **Native ADC & IAM:** The attached Cloud Run service account has native ADC access and least-privilege IAM permissions (`roles/datastore.user` for Firestore database `ai-studio-a1a4d2f2-6e65-4b32-a5ef-147c49a02e85`).
3. **Verified read/write probe:** Confirm Firestore REST/Admin metadata and document access succeeds with `200` (no `403 PERMISSION_DENIED`) before modifying code or rules.
4. **Firebase Storage readiness (for uploaded materials):** Provision bucket `zesty-coda-k01dl.firebasestorage.app` and grant the Cloud Run service account least-privilege object permissions (e.g., `roles/storage.objectAdmin` scoped to the bucket), verifying the `404` is resolved.
5. **Pre-migration backup:** Export/snapshot all existing `.data/xp/*.json` and any `.data/materials/**` files before importing them into Firestore/Storage.
6. **Production startup check:** Verify `package.json` `"start"` script executes compiled JS cleanly or via `tsx` if running TypeScript `server.ts` directly.
7. **Post-migration lockdown:** Once Admin SDK reads/writes are live and verified, remove bounded client-side `totalXp`/`coins` write allowance from `firestore.rules` Action 2 and deploy rules.
8. **Optional pre-migration hygiene:** Clean up pre-existing duplicate route blocks in `server.ts` (Functions 6–9) and duplicate type/branch lines in `src/lib/types.ts` and `src/App.tsx`.
