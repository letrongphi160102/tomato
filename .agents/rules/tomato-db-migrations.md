---
trigger: glob
globs: 'src/core/db/**'
description: 'Drizzle ORM, PostgreSQL 16 schema conventions, immutable SQL migration chain, and Row-Level Security (RLS) standards'
---

# Database, Drizzle Schema, Migrations & RLS Standards

## 1. Connection Pool & Schema Conventions (`src/core/db/`)

- Access PostgreSQL via the `getDb()` / `getDatabasePool()` singletons (`src/core/db/index.ts`) using `normalizePostgresConnectionString` (`src/core/db/connection-string.ts`) and serverless-safe `statement_timeout: 5_000` (Neon Pooled connection at runtime, Direct Connection for DDL migrations).
- **Standard Column Conventions** in `src/core/db/schema/*.ts` (always re-export from `src/core/db/schema/index.ts`):
  - Internal primary key `id: uuid('id').primaryKey()` generated in the application layer via `generateUuidV7()` (`src/core/crypto/id.ts`).
  - Public identifier `publicId: varchar('public_id', { length: 36 }).notNull().unique()` generated via `generatePublicId()` (CSPRNG UUIDv4) on all API-facing tables.
  - All timestamp columns must use `timestamp(..., { withTimezone: true })` (`TIMESTAMPTZ`).
- **Constraints & Indexes**: Declare `CHECK` constraints for data invariants (non-negative counters `>= 0`, anti-self-reference `follower_id <> followee_id`, `blocker_id <> blocked_id`, `caller_id <> callee_id`, `pending_messages_sent <= 3`, `edit_count <= 5`, `ciphertext_size_bytes` bounds); use composite foreign keys `(conversation_id, message_id)` on message-scoped child tables (`message_pins`, `message_reactions`); align indexes tightly with query patterns (`varchar_pattern_ops`, `gin_trgm_ops`, `(conversation_id, seq DESC)`).
- Catch concurrent race conditions with `isPostgresUniqueViolation` and `extractPostgresConstraintName` (`src/core/db/errors.ts`) to handle idempotently or return `409` instead of leaking `500` errors. When deleting a child row referenced by a nullable parent FK (e.g., `cinema_rooms.current_queue_item_id` → `cinema_queue_items.id` `ON DELETE SET NULL`), always resolve the replacement explicitly (`resolveNextActiveQueueItemId` → `null` when empty) so follow-up `UPDATE`s never write back the deleted ID.

## 2. Immutability of Committed Migrations (`0000`–`0016`)

- **NEVER edit, delete, rename, or squash** any committed SQL migration file in `src/core/db/migrations/` (`0000_init_auth_schema.sql` → `0016_add_cinema_rooms_rls.sql`) or any snapshot/`_journal.json` entry under `src/core/db/migrations/meta/`.
- Quick reference map (30 tables total across 17 migrations):
  - `0000`–`0002`: Core Auth (`users`, `auth_identities`, `sessions`, `verification_tokens`, `audit_logs`), `full_name`/`username`/`gender`, `password_change_ticket`.
  - `0003`–`0005`: `pg_trgm`, `user_handle_history`, `@handle` + privacy flags, `follows`, `blocks`, `notifications` (`dedupe_key`).
  - `0006`–`0009`: E2EE & Direct Chat + RLS (`user_e2ee_devices` + `is_sync_key`, `user_e2ee_key_backups`, `conversations` + `direct_pair_key`, `conversation_participants`, `messages`, `message_user_deletions`, `message_attachments`).
  - `0010`–`0012`: 1-on-1 Calls, Chat Interactions, RLS & Performance Indexes (`call_sessions`, `call_event_meta`, `reply_to_message_id`, `is_forwarded`, `pinned_at`/`muted_at`, `message_pins`, `message_reactions`, `idx_messages_conv_sender_seq_desc`).
  - `0013`–`0014`: Games Hub + RLS (`sudoku_games`, `sudoku_records`, `flappy_orbs_runs`, `flappy_orbs_records`).
  - `0015`: Zero-Knowledge E2EE Private Diary + User Timezone + RLS (`diary_entries`, `diary_images`, `diary_storage_deletions`, `users.timezone`).
  - `0016`: Synced Watch-Together Cinema + RLS (`cinema_rooms`, `cinema_room_members`, `cinema_queue_items`, `cinema_chat_messages`).

## 3. Generating & Applying New Migrations (`0017+`)

1. Update `src/core/db/schema/*` (re-export in `schema/index.ts`) and run `npm run db:generate` (`drizzle.config.ts` enforces `strict: true`) to generate the next incremental `.sql` file.
2. Append `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`, SQL helper functions, or partial indexes if Drizzle does not emit them automatically; include safe backfill steps for existing rows before enforcing `NOT NULL`.
3. Validate with `npm run db:check` and apply via `npm run db:migrate`. **Never run `drizzle-kit push`** against shared branches or Production.

## 4. PostgreSQL Row-Level Security (RLS) & Transaction Locks (`src/core/db/rls.ts`)

- All E2EE, Messaging, Call, Games, Diary, Cinema, and per-user RLS tables (21 tables: `user_e2ee_devices`, `user_e2ee_key_backups`, `conversations`, `conversation_participants`, `messages`, `message_user_deletions`, `message_attachments`, `call_sessions`, `message_reactions`, `message_pins`, `sudoku_games`, `sudoku_records`, `flappy_orbs_runs`, `flappy_orbs_records`, `diary_entries`, `diary_images`, `diary_storage_deletions`, `cinema_rooms`, `cinema_room_members`, `cinema_queue_items`, `cinema_chat_messages`) must enable `ENABLE ROW LEVEL SECURITY` with explicit policies for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`.
- Reuse standard SQL helpers (`public.app_current_user_id()`, `public.app_is_conversation_member(conv_id)`, `public.app_user_has_active_call(target_user_id)`, `public.app_sweep_stale_calls_for_user(target_user_id)`, `public.app_has_block_between(...)`, `public.app_are_mutual_followers(...)`, `public.app_is_cinema_room_owner(...)`, `public.app_is_cinema_room_member(...)`, `public.app_can_access_cinema_room(...)`, plus Diary/Cinema cleanup & admission helpers). Every new `SECURITY DEFINER` function (used strictly to avoid RLS recursion or support scheduled maintenance) must specify `SET search_path = public`.
- **PL/pgSQL `RETURNS TABLE` Column Qualification**: Output column names declared in `RETURNS TABLE (...)` become implicit PL/pgSQL OUT variables and trigger `42702: column reference is ambiguous` against unqualified columns in `SELECT`/`UPDATE`/`WHERE` statements. Always alias tables explicitly (`AS "cr"`, `AS "cm"`) and qualify every column reference inside PL/pgSQL functions, and verify every new RLS migration under the `NOBYPASSRLS` test role (`tomato_rls_verify_role`) via `npm run test:integration`.
- Every query touching RLS-protected tables **must execute inside `withRlsContext(actorUserId, async (tx) => ...)`** (or `applyRlsSessionContext(tx, actorUserId)`) using transaction-local `set_config('app.current_user_id', ..., true)` to prevent identity bleed across pooled connections.
- Preserve atomic concurrency locks: `FOR UPDATE` on `conversations` when allocating `messages.seq`, and `pg_advisory_xact_lock` when rotating session `family_id` chains.
