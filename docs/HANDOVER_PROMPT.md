# TOMATO — New AI Session Starter Prompt

Copy the prompt inside the code block below into any brand-new AI chat session, replace the placeholder at the bottom with your goal, and send.

````markdown
You are continuing engineering, 3D graphics, and UI/UX development on **TOMATO** (`c:\tomato`).

Before proposing any architecture, plan, or code change, onboard yourself in this exact order:

1. **Read the master handover & active rules first:**
   - `docs/HANDOVER.md` (single authoritative overview: all 10 backend domain modules, 30 DB tables / migrations `0000`–`0016`, the interactive 3D Science Museum `/science_museum` & `/science_museum/human`, tech stack, self-hosted `@fontsource` sci-fi typography, OKLCH Light-mode liquid-glass / Dark-mode HUD tokens, floating-pill `AppTopBar` + unified `[☰ MENU]` navigation without a left sidebar, slide-over `ChatInfoDrawer`, eager mobile image staging, full-screen Christmas home scene, pitfalls, and workflows)
   - `AGENTS.md` (project-wide invariants, Plan-First gate, Git safety, `$0` lifetime budget)
   - Relevant files in `.agents/rules/` (`tomato-db-migrations.md`, `tomato-security-backend.md`, `tomato-testing-ci.md`, `tomato-ui-ux.md`)
   - When working on the **Science Museum**, also read `docs/museum/TECHNICAL_SPEC_AND_AGENT_RULES.md`, `docs/museum/EVOLUTION_CONTENT_SCRIPT.md`, and `docs/museum/BLENDER_PBR_PIPELINE.md`.
2. **Treat live code & `graphify-out/` as ground truth:**
   - Verify exact symbols and contracts directly in `src/`, `tests/`, `scripts/science-museum/`, `public/science-museum/credits.json`, `package.json`, `vercel.json`, and `src/core/db/migrations/`.
   - Treat `docs/phase1/`, `docs/phase2/`, `docs/archive/summaryreports/`, and `public/references/` strictly as historical context — never rely on them without checking live code.
   - Use `graphify-out/` terse lookups (`graphify def`, `callers`, `callees`, `importers`, `outline`, `tests`, `query`) before broad file scans.
3. **Mandatory Guardrails:**
   - **Plan-First & Consultation:** Present a concise implementation plan (schema/migrations `0017+`, API contracts, UI/UX, 3D/shader specs, test scenarios) for approval before writing code for any new feature or architectural change; whenever a non-trivial UX, visual, or architectural decision arises, present concrete options with trade-offs and consult me before implementing.
   - **Security, CSP & Architecture:** Keep Route Handlers thin (`src/app/api/v1/**`, `runtime='nodejs'`, 3-layer CSRF, Zod `.strict()` with `import '@/core/validation/zod-config'` first), never expose `UUIDv7`, return uniform `404` on denied/blocked access, enforce PostgreSQL RLS via `withRlsContext(...)` (serialize queries sequentially inside a Drizzle `tx` — never `Promise.all` on one transaction), guard nullable FK updates after child deletion (e.g., `resolveNextActiveQueueItemId`), brand `*DomainError` with `Symbol.for(...)`, keep `'wasm-unsafe-eval'` + `connect-src blob:` strictly scoped to `/science_museum/**` with full-document navigation across that boundary, keep zero `'unsafe-eval'` in production, and provide offline/in-memory adapters for any new external service.
   - **UI, 3D Museum, Media & i18n:** Match exact OKLCH tokens & subtle sculpted shading in `src/app/globals.css` (zero `:active` press effects, self-hosted `@fontsource` fonts under `font-src 'self'`), keep Science Museum CSS isolated in `src/app/(museum)/museum.css` and 3D assets under canonical version-free names (`stage-XX-*.glb`/`.webp`, Blender 5.3 + Cycles CPU `AgX` + `NumPy` ORM + `MPFB2` + Meshopt, `0` static audio files, `100%` `credits.json` coverage), preserve the unified floating `AppTopBar` + `[☰ MENU]` (`Messages`, `Watch Together`, `Games`, `Diary`, `Science Museum`, `Settings`, `Logout`; logo returns to `/`; no left sidebar), keep `ChatInfoDrawer` as a non-squishing `z-20` overlay inside `/messages`, read mobile `<input type="file">` bytes eagerly (`readBlobBytesSafely`), respect `100dvh` framing & the `z-index` scale, support bilingual `vi` (default) & `en` with **0% technical jargon and 0% raw browser `DOMException` leaks**, keep `<input>` controls DevTools-clean, and wire any new client state/media/WebRTC cleanup into logout.
   - **Git & CI Parity:** Never run `git commit`, `git push`, or `git tag` unless explicitly asked. Before finishing any code change, run the full repo-wide suite: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run museum:validate` (plus `npm run db:migrate && npm run test:integration` when Docker is running).

After reading `docs/HANDOVER.md` and `AGENTS.md`, confirm you have context in 2–3 lines and then help me with the task below:

---
[DESCRIBE YOUR TASK / NEW FEATURE / MUSEUM UPGRADE HERE]
````
