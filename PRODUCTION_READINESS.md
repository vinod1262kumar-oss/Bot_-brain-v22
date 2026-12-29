# Bot_ brain — Production-Ready Engineering Roadmap & Verification Matrix

This document tracks the current engineering posture, measurable reliability targets, architecture evaluations, and remaining external infrastructure required before declaring **Bot_ brain** production-ready.

---

## 1. Service Level Objectives (SLOs) & Error Budgets

| Service Area | Target SLO | Latency / Performance Target | 30-Day Error Budget |
| :--- | :--- | :--- | :--- |
| Availability (core API & app shell) | **99.5%** | Health checks < 150 ms | ~3.6 hours downtime / 30 days |
| Non-AI API endpoints (XP, roster, flags, assets) | **99.5%** | p95 < **400 ms** | 0.5% failed (5xx) requests |
| AI endpoints (Tutor, Quiz, Visual Explorer) | **98.5%** | p95 < **8,000 ms** (bounded at 8 concurrent) | 1.5% failed/timeout requests |
| Static 3D assets & images (range/cache) | **99.9%** | ETag `304` or byte-range `206` < 100 ms | 0.1% failed asset reads |

### Target RTO / RPO
- **Current container-local storage (`.data/`):** Best-effort local recovery via `node scripts/backup-restore-check.mjs`; container replacement without mounted volumes risks data loss (**RTO/RPO not production-grade yet**).
- **Target Cloud Firestore + Cloud Storage (`zesty-coda-k01dl`):** Target **RPO <= 24 h** (daily scheduled exports) and **RTO <= 1 h** (documented restore into new database/bucket).

---

## 2. Status Matrix

### Already Present in Repository
- **Authentication:** Firebase Google Sign-In with server-side `jose` JWKS ID-token verification (`server.ts`).
- **Firestore Rules:** Default-deny, owner-scoped `firestore.rules` with schema validation and bounded field checks (Action 2 bounded client writes remain until Cloud Run migration).
- **Secrets Handling:** `GEMINI_API_KEY` stays server-side only; `src/lib/errorTracker.ts` redacts Bearer tokens, API keys, JWTs, emails, passwords, cookies, and query secrets.
- **Asset Pipeline Integrity:** Magic-byte image checks, GLB/GLTF structure validation, path-traversal confinement, atomic file writes, HTTP `206` byte-range streaming (`server/assetPipeline.ts`), and `vite.config.ts` build-time asset verification.
- **Observability & Flags:** `/api/health`, `/api/health/live`, `/api/health/ready`, `/api/config/flags`, admin-gated `/api/admin/flags`, rate-limited `/api/client-error`, and React `ErrorBoundary`.
- **Performance & Bundle Splitting:** Route-level `lazyWithRetry` code splitting, vendor chunking (`react-vendor`, `three-core`, `three-addons`, `charts-vendor`, `firebase-vendor`), `Cache-Control` + `ETag`, and Firestore cache fallback for offline reads.
- **UX Foundations:** Accessible `aria-live="polite"` toast notifications with Undo callback support (`ToastProvider.tsx`), `online`/`offline` listeners, and preserved retro white-and-orange `Bot_ brain` identity.

### Newly Implemented in This Upgrade
- **Security Middleware (`server/security.ts`):**
  - Malware/suspicious payload scanner (`scanUploadedBuffer`) covering EICAR signature, PE/MZ & ELF headers, shell shebangs, PDF active JS/Launch/EmbeddedFile tags, text/GLTF script tags, and trailing image polyglot scripts.
  - Non-executable quarantine storage under `.data/quarantine/<uid>/` (`0600` permissions) with `422` upload rejection and `403` download block on quarantined material records.
  - Tiered sliding-window rate limiters (general API 240/min, uploads 20/min, AI heavy 30/min) and bounded AI concurrency limiter (`max 8` in-flight).
  - Security headers (`X-Request-Id`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`), keeping AI Studio iframe embedding intact.
  - Same-origin verification guard for state-changing `/api/*` requests (`403` on foreign `Origin`).
  - Redacted structured JSON request logging for `>= 400` or slow (`>= 1200 ms`) API calls.
  - Weak ETag + conditional `If-None-Match` → `304 Not Modified` responses on `/api/config/flags` and range-streamed files.
  - Graceful `SIGTERM`/`SIGINT` HTTP connection draining with a 10-second failsafe exit.
- **Verification & Safety Scripts:**
  - `scripts/secret-scan.mjs` — zero-dependency repo secret scanner (excludes generated/public assets and allows public Firebase web config).
  - `scripts/backup-restore-check.mjs` — non-destructive SHA-256 snapshot and isolated temp-directory restore/JSON check for `.data/`.
  - `scripts/verify-security.ts` — unit checks + live HTTP contract & authorization test suite.
- **Premium UX Additions:**
  - Persistent light/dark theme toggle (`src/lib/theme.ts`, `@custom-variant dark` + `html.dark` retro charcoal/amber palette in `src/index.css`) while keeping retro white-and-orange as the default.
  - Accessible Notification Inbox (`src/lib/notifications.ts`, `src/components/NotificationInbox.tsx`) with unread badge, mark-all-read, dismiss, and clear-all with Undo toast.
  - Persistent offline banner (`WifiOff`) + `AbortController` cleanup for `fetchFeatureFlags()`.
  - `beforeunload` unsaved-changes guard on `ProfileSettingsPage.tsx`.

### Deferred — Infrastructure & Owner Configuration Required
1. **Cloud Run Migration & Authoritative Firestore/Storage (`FIRESTORE_MIGRATION_STATUS.md` — Option C):**
   - Authoritative student XP stays in `.data/xp/<uid>.json` and uploads in `.data/materials/<uid>/` until the app runs on Cloud Run in project `zesty-coda-k01dl` with Application Default Credentials (ADC).
   - Once migrated, tighten Action 2 in `firestore.rules` so clients cannot self-write XP/coins.
2. **WebAuthn Passkeys:**
   - Requires a dedicated production HTTPS RP ID / domain, secure credential storage in Firestore/server backend, recovery-code flow, and Firebase custom-token integration.
3. **Enterprise Malware Scanning (ClamAV / Cloud Storage Scanner):**
   - Current scanner covers common signatures, embedded executables, PDF active actions, and script polyglots in-process. For full antivirus coverage at scale, attach an asynchronous ClamAV or cloud malware-scanning pipeline before serving user uploads.
4. **Encryption-Key Rotation (Cloud KMS):**
   - Managed key rotation with envelope encryption requires Google Cloud KMS enabled in project `zesty-coda-k01dl` with versioned key aliases.
5. **Container Image Signing (Cosign / Artifact Registry):**
   - Implement in CI/CD once Docker images are pushed to Artifact Registry, verifying signatures before Cloud Run promotion.
6. **Least-Privilege Service Accounts, Staging & Blue-Green Deployments:**
   - Configure dedicated Cloud Run runtime service account (minimum Firestore/Storage/KMS/AI permissions), separate staging project/environment, and Cloud Run traffic-splitting blue-green revisions.
7. **Automated Backups, Centralized Error Tracking & Chaos Drills:**
   - Schedule daily Firestore/GCS export jobs, attach an external error sink (e.g., Cloud Error Reporting / Sentry), and run periodic restore + WebSocket reconnect drills in staging.
8. **Cross-Instance WebSocket Broadcasting:**
   - Required only when scaling beyond 1 Cloud Run instance for real-time Arena PvP (e.g., Redis Pub/Sub or Memorystore).

---

## 3. Architecture Evaluations (Why Extra Infra Was Intentionally Skipped)

| Concept | Decision | Rationale |
| :--- | :--- | :--- |
| **CQRS** | Deferred | Current read/write volume is served cleanly by one Node/Express server and Firestore; splitting adds sync complexity without measured benefit. |
| **Database Sharding** | Deferred | Single Firestore database (`ai-studio-a1a4d2f2-6e65-4b32-a5ef-147c49a02e85`) auto-scales horizontally when indexed properly. |
| **Distributed Locks** | Deferred | Single-instance atomic writes protect `.data/`; Firestore transactions will handle multi-instance atomicity after migration. |
| **API Gateway / K8s** | Deferred | One full-stack service serves API + Vite SPA; Cloud Run handles TLS, autoscaling, and revisions natively. |
| **Connection Pooling** | N/A | Firestore/HTTP APIs are stateless; only relevant if a relational SQL database is introduced later. |
| **CDN & Static Caching** | Ready for Cloud CDN | Assets already emit strong `Cache-Control`, `ETag`/`304`, and `206` byte-range headers so Cloud CDN can sit directly in front once deployed. |

---

## 4. Known Limitations & Remaining Feature Notes
- **Version History & Customizable Dashboard:** Deferred to keep existing retro dashboard clean and avoid introducing unrequested layout complexity.
- **Rate Limiter Scope:** In-memory sliding-window buckets protect a single server instance; migrate to a shared store when horizontally scaling.
- **Production Readiness Status:** **NOT yet declared production-ready** until Cloud Run migration, owner-configured WebAuthn/KMS/ClamAV/CI signing, automated cloud backups, and staging chaos/restore drills are verified.
