# Bot_ brain — Repository & Coding-Agent Guidelines

This file provides repository-wide instructions for coding agents working in the **Bot_ brain** workspace.

---

## 1. Existing Architecture & Preservation Rules

Always inspect existing modules before modifying code, and strictly preserve:

- **Brand & Visual Design:**
  - Keep the official `Bot_ brain` name, logo (`/assets/bot-brain-logo.png`), light retro learning dashboard UI, and separate dark navy/gold cinematic character & Fight Arena interfaces intact.
- **Completed Features (Functions 1–13):**
  - Preserve Student Onboarding, Dashboard, AI Tutor & conversation history, Study Materials privacy rules, Learning History, Learning Challenges, Learning Analytics, Visual Explorer, 20-Level Progression Upgrade (XP + verified study-time requirements), 10 Playable Heroes (`200 HP` invariant) + 10 `COMING SOON` Future Slots, Character Collection, Character Evolution, Fight Arena 3D, Royal Vault (predetermined milestones, zero gambling/spinning wheels), Virtual Shop, and Achievements.
- **Persistence & Deferred Cloud Migration (`FIRESTORE_MIGRATION_STATUS.md`):**
  - Respect **Option C (Deferred)**: authoritative progression records live under `.data/xp/<uid>.json` (and uploaded materials under `.data/materials/<uid>/`).
  - Do **not** install `firebase-admin`, generate service-account credentials, modify `firestore.rules`, or delete `.data/` records unless explicitly authorized after verified Cloud Run ADC deployment in project `zesty-coda-k01dl`.
- **Single-Port Full-Stack Runtime:**
  - Express + Vite middleware runs on port `3000` (`server.ts`, `npm run dev` / `npm run build` / `npm run lint`).

---

## 2. Blender & 3D Asset Pipeline Guidance (`BLENDER_WORKFLOW.md`)

Consult `BLENDER_WORKFLOW.md` for all Blender modeling, rigging, MCP automation, and Three.js `.glb` work:

- **Repository Reference:** <https://github.com/ahujasid/mcp-for-blender>
- **Setup Command (Workstation Only):** `uvx mcp-for-blender setup`
- **Platform Boundary:**
  - Blender and Blender MCP **must run on a desktop or remote workstation** with Blender, Python, and `uv`/`uvx` installed.
  - **Never claim** that Android mobile devices or the Google AI Studio cloud sandbox host Blender directly.
- **Socket Security:**
  - Keep Blender MCP's unauthenticated socket bound strictly to `127.0.0.1` (`localhost`). Never bind to `0.0.0.0` or expose the port publicly.
- **Same 3D Model Everywhere:**
  - All 10 playable heroes must reuse the exact same 3D model across **Character Collection (`HeroStage3D.tsx`)**, **Character Evolution (`EvolutionPage.tsx`)**, **Character Selection**, **Fight Arena Intro**, **Active Battle Gameplay (`Arena3DViewport.tsx`)**, and **Victory/Defeat**.
  - Export `.glb` heroes to `public/assets/models/heroes/<heroId>.glb` matching the animation clip names in `src/lib/arena3d/characterRig3d.ts` (`idle`, `walk`, `run`, `intro`, `attack_basic`, `attack_super`, `jump`, `defend`, `hit`, `victory`, `defeat`).
  - Always load skinned `.glb` models using `GLTFLoader` + `SkeletonUtils.clone`, keep procedural fallback intact, dispose Three.js resources on unmount, and avoid CSS `backdrop-filter` over WebGL canvases.

---

## 3. Coding Verification Checklist

Before finishing any code change turn:
- Run `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`).
- Never introduce mock/hardcoded placeholder balances or bypass server-side authorization checks.
- Do not modify `package.json`, `.data/`, or `firestore.rules` unless explicitly requested.
