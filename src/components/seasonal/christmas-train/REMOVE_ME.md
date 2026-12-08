# Removing the Christmas Homepage Scene

This seasonal homepage scene is completely self-contained so you can disable or delete it in seconds after the holiday season ends — with zero edits to `globals.css`, `app-shell.tsx`, CSP headers, `package.json`, or `src/lib/i18n/`.

## Option 1 — Instant Disable (5 seconds)

Open [`src/components/seasonal/config.ts`](../config.ts) and change:

```ts
export const ENABLE_CHRISTMAS_HOME_SCENE = false;
```

The default homepage immediately returns and Next.js tree-shakes the Christmas scene out of the client bundle.

## Option 2 — Complete Permanent Removal (30 seconds)

1. Delete the entire folder:
   - `src/components/seasonal/`
2. Delete the standalone unit test:
   - `tests/unit/christmas-train-scene.test.ts`
3. In `src/components/home/authenticated-home.tsx`, remove:
   - The `ChristmasTrainScene` and `ENABLE_CHRISTMAS_HOME_SCENE` imports
   - The 3-line `if (ENABLE_CHRISTMAS_HOME_SCENE) { return <ChristmasTrainScene />; }` block
4. Run `npm run typecheck && npm run lint && npm test` to confirm everything is green.
