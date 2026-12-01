import { config } from 'zod';

/**
 * Shared Zod configuration for both Server and Client; MUST be imported BEFORE any schema declaration:
 * - `jitless: true` completely disables Zod v4's `new Function(...)` JIT codegen path.
 * - Prevents Zod from probing `new Function("")` when initializing `z.object(...)` in the browser,
 *   avoiding Production CSP violations (where `'unsafe-eval'` is disallowed) in DevTools.
 * - Validation semantics remain 100% identical; only skips the JIT fast path that browser CSP blocks anyway.
 */
config({ jitless: true });
