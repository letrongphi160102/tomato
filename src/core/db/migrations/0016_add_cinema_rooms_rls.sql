CREATE TYPE "public"."cinema_danmaku_position" AS ENUM('scroll', 'top', 'bottom');--> statement-breakpoint
CREATE TYPE "public"."cinema_playback_state" AS ENUM('idle', 'playing', 'paused');--> statement-breakpoint
CREATE TYPE "public"."cinema_room_control_mode" AS ENUM('host_only', 'collaborative');--> statement-breakpoint
CREATE TYPE "public"."cinema_room_status" AS ENUM('active', 'ended');--> statement-breakpoint
CREATE TYPE "public"."cinema_room_visibility" AS ENUM('mutual_friends', 'invite_only');--> statement-breakpoint
CREATE TYPE "public"."cinema_video_source" AS ENUM('youtube');--> statement-breakpoint
CREATE TABLE "cinema_chat_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"room_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"body" varchar(300) NOT NULL,
	"fly_as_danmaku" boolean DEFAULT true NOT NULL,
	"danmaku_color" varchar(7) DEFAULT '#FFFFFF' NOT NULL,
	"danmaku_position" "cinema_danmaku_position" DEFAULT 'scroll' NOT NULL,
	"video_time_sec" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cinema_chat_messages_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "uq_cinema_chat_messages_room_seq" UNIQUE("room_id","seq"),
	CONSTRAINT "chk_cinema_chat_messages_seq_positive" CHECK ("cinema_chat_messages"."seq" >= 1),
	CONSTRAINT "chk_cinema_chat_messages_body_range" CHECK (char_length("cinema_chat_messages"."body") >= 1 AND char_length("cinema_chat_messages"."body") <= 300),
	CONSTRAINT "chk_cinema_chat_messages_video_time_range" CHECK ("cinema_chat_messages"."video_time_sec" IS NULL OR ("cinema_chat_messages"."video_time_sec" >= 0 AND "cinema_chat_messages"."video_time_sec" <= 86400))
);
--> statement-breakpoint
CREATE TABLE "cinema_queue_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"room_id" uuid NOT NULL,
	"added_by_user_id" uuid NOT NULL,
	"source_type" "cinema_video_source" DEFAULT 'youtube' NOT NULL,
	"source_video_id" varchar(32) NOT NULL,
	"title" varchar(160) NOT NULL,
	"channel_name" varchar(120),
	"thumbnail_url" varchar(300),
	"duration_sec" integer,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cinema_queue_items_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "uq_cinema_queue_items_room_position" UNIQUE("room_id","position") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "chk_cinema_queue_items_position_non_negative" CHECK ("cinema_queue_items"."position" >= 0),
	CONSTRAINT "chk_cinema_queue_items_duration_range" CHECK ("cinema_queue_items"."duration_sec" IS NULL OR ("cinema_queue_items"."duration_sec" >= 0 AND "cinema_queue_items"."duration_sec" <= 86400)),
	CONSTRAINT "chk_cinema_queue_items_video_id_non_empty" CHECK (char_length("cinema_queue_items"."source_video_id") >= 1 AND char_length("cinema_queue_items"."source_video_id") <= 32)
);
--> statement-breakpoint
CREATE TABLE "cinema_room_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"room_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"kicked_at" timestamp with time zone,
	"kicked_by_user_id" uuid,
	"voice_joined" boolean DEFAULT false NOT NULL,
	"voice_muted" boolean DEFAULT false NOT NULL,
	"voice_joined_at" timestamp with time zone,
	CONSTRAINT "uq_cinema_room_members_room_user" UNIQUE("room_id","user_id"),
	CONSTRAINT "chk_cinema_room_members_kick_marks_left" CHECK ("cinema_room_members"."kicked_at" IS NULL OR "cinema_room_members"."left_at" IS NOT NULL),
	CONSTRAINT "chk_cinema_room_members_voice_requires_active" CHECK (NOT "cinema_room_members"."voice_joined" OR ("cinema_room_members"."left_at" IS NULL AND "cinema_room_members"."kicked_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "cinema_rooms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"owner_id" uuid NOT NULL,
	"active_host_id" uuid,
	"title" varchar(80) NOT NULL,
	"visibility" "cinema_room_visibility" DEFAULT 'mutual_friends' NOT NULL,
	"control_mode" "cinema_room_control_mode" DEFAULT 'host_only' NOT NULL,
	"status" "cinema_room_status" DEFAULT 'active' NOT NULL,
	"invite_code" varchar(12) NOT NULL,
	"max_participants" smallint DEFAULT 6 NOT NULL,
	"current_queue_item_id" uuid,
	"playback_state" "cinema_playback_state" DEFAULT 'idle' NOT NULL,
	"playback_anchor_sec" double precision DEFAULT 0 NOT NULL,
	"playback_anchor_at" timestamp with time zone DEFAULT now() NOT NULL,
	"playback_rate" real DEFAULT 1 NOT NULL,
	"state_version" integer DEFAULT 1 NOT NULL,
	"next_chat_seq" integer DEFAULT 0 NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "cinema_rooms_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "chk_cinema_rooms_title_non_empty" CHECK (char_length("cinema_rooms"."title") >= 1 AND char_length("cinema_rooms"."title") <= 80),
	CONSTRAINT "chk_cinema_rooms_max_participants_range" CHECK ("cinema_rooms"."max_participants" >= 1 AND "cinema_rooms"."max_participants" <= 6),
	CONSTRAINT "chk_cinema_rooms_anchor_sec_range" CHECK ("cinema_rooms"."playback_anchor_sec" >= 0 AND "cinema_rooms"."playback_anchor_sec" <= 86400),
	CONSTRAINT "chk_cinema_rooms_playback_rate_allowed" CHECK ("cinema_rooms"."playback_rate" IN (0.5, 0.75, 1, 1.25, 1.5, 1.75, 2)),
	CONSTRAINT "chk_cinema_rooms_state_version_positive" CHECK ("cinema_rooms"."state_version" >= 1),
	CONSTRAINT "chk_cinema_rooms_next_chat_seq_non_negative" CHECK ("cinema_rooms"."next_chat_seq" >= 0),
	CONSTRAINT "chk_cinema_rooms_ended_binding" CHECK (("cinema_rooms"."status" = 'active' AND "cinema_rooms"."ended_at" IS NULL) OR ("cinema_rooms"."status" = 'ended' AND "cinema_rooms"."ended_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "cinema_chat_messages" ADD CONSTRAINT "cinema_chat_messages_room_id_cinema_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."cinema_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_chat_messages" ADD CONSTRAINT "cinema_chat_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_queue_items" ADD CONSTRAINT "cinema_queue_items_room_id_cinema_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."cinema_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_queue_items" ADD CONSTRAINT "cinema_queue_items_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_room_members" ADD CONSTRAINT "cinema_room_members_room_id_cinema_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."cinema_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_room_members" ADD CONSTRAINT "cinema_room_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_room_members" ADD CONSTRAINT "cinema_room_members_kicked_by_user_id_users_id_fk" FOREIGN KEY ("kicked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_rooms" ADD CONSTRAINT "cinema_rooms_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_rooms" ADD CONSTRAINT "cinema_rooms_active_host_id_users_id_fk" FOREIGN KEY ("active_host_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cinema_rooms" ADD CONSTRAINT "cinema_rooms_current_queue_item_id_cinema_queue_items_id_fk" FOREIGN KEY ("current_queue_item_id") REFERENCES "public"."cinema_queue_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_cinema_chat_messages_room_seq_desc" ON "cinema_chat_messages" USING btree ("room_id","seq" DESC);--> statement-breakpoint
CREATE INDEX "idx_cinema_queue_items_room_position" ON "cinema_queue_items" USING btree ("room_id","position");--> statement-breakpoint
CREATE INDEX "idx_cinema_room_members_active_room" ON "cinema_room_members" USING btree ("room_id","joined_at") WHERE "cinema_room_members"."left_at" IS NULL AND "cinema_room_members"."kicked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_cinema_room_members_active_user" ON "cinema_room_members" USING btree ("user_id") WHERE "cinema_room_members"."left_at" IS NULL AND "cinema_room_members"."kicked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_cinema_rooms_one_active_per_owner" ON "cinema_rooms" USING btree ("owner_id") WHERE "cinema_rooms"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_cinema_rooms_active_invite_code" ON "cinema_rooms" USING btree ("invite_code") WHERE "cinema_rooms"."status" = 'active';--> statement-breakpoint
CREATE INDEX "idx_cinema_rooms_active_visibility_activity" ON "cinema_rooms" USING btree ("visibility","last_activity_at") WHERE "cinema_rooms"."status" = 'active';--> statement-breakpoint
CREATE INDEX "idx_cinema_rooms_ended_at" ON "cinema_rooms" USING btree ("ended_at") WHERE "cinema_rooms"."status" = 'ended';--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_has_block_between"("p_user_a" uuid, "p_user_b" uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."blocks" AS "b"
    WHERE ("b"."blocker_id" = "p_user_a" AND "b"."blocked_id" = "p_user_b")
       OR ("b"."blocker_id" = "p_user_b" AND "b"."blocked_id" = "p_user_a")
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_are_mutual_followers"("p_user_a" uuid, "p_user_b" uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT "p_user_a" <> "p_user_b"
    AND EXISTS (
      SELECT 1
      FROM "public"."follows" AS "f1"
      WHERE "f1"."follower_id" = "p_user_a"
        AND "f1"."followee_id" = "p_user_b"
        AND "f1"."status" = 'following'
    )
    AND EXISTS (
      SELECT 1
      FROM "public"."follows" AS "f2"
      WHERE "f2"."follower_id" = "p_user_b"
        AND "f2"."followee_id" = "p_user_a"
        AND "f2"."status" = 'following'
    );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_is_cinema_room_owner"("p_room_id" uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."cinema_rooms" AS "r"
    WHERE "r"."id" = "p_room_id"
      AND "r"."owner_id" = "public"."app_current_user_id"()
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_is_cinema_room_member"("p_room_id" uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."cinema_room_members" AS "m"
    INNER JOIN "public"."cinema_rooms" AS "r" ON "r"."id" = "m"."room_id"
    WHERE "m"."room_id" = "p_room_id"
      AND "m"."user_id" = "public"."app_current_user_id"()
      AND "m"."left_at" IS NULL
      AND "m"."kicked_at" IS NULL
      AND NOT "public"."app_has_block_between"("r"."owner_id", "public"."app_current_user_id"())
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_can_access_cinema_room"("p_room_id" uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM "public"."cinema_rooms" AS "r"
    WHERE "r"."id" = "p_room_id"
      AND (
        "r"."owner_id" = "public"."app_current_user_id"()
        OR "public"."app_is_cinema_room_member"("r"."id")
        OR (
          "r"."status" = 'active'
          AND "r"."visibility" = 'mutual_friends'
          AND NOT "public"."app_has_block_between"("r"."owner_id", "public"."app_current_user_id"())
          AND "public"."app_are_mutual_followers"("r"."owner_id", "public"."app_current_user_id"())
          AND NOT EXISTS (
            SELECT 1
            FROM "public"."cinema_room_members" AS "km"
            WHERE "km"."room_id" = "r"."id"
              AND "km"."user_id" = "public"."app_current_user_id"()
              AND "km"."kicked_at" IS NOT NULL
          )
        )
      )
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."cinema_sweep_stale_members"(
  "p_room_id" uuid,
  "p_stale_cutoff" timestamp with time zone,
  "p_now" timestamp with time zone
)
RETURNS TABLE (
  "swept_user_id" uuid,
  "new_active_host_id" uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room "public"."cinema_rooms"%ROWTYPE;
  v_next_host uuid;
  v_swept_ids uuid[];
BEGIN
  SELECT * INTO v_room
  FROM "public"."cinema_rooms" AS "cr"
  WHERE "cr"."id" = "p_room_id"
  FOR UPDATE;

  IF NOT FOUND OR v_room."status" <> 'active' THEN
    RETURN;
  END IF;

  WITH swept AS (
    UPDATE "public"."cinema_room_members" AS "cm"
    SET "left_at" = "p_now",
        "voice_joined" = false,
        "voice_muted" = false,
        "voice_joined_at" = NULL
    WHERE "cm"."room_id" = "p_room_id"
      AND "cm"."left_at" IS NULL
      AND "cm"."kicked_at" IS NULL
      AND "cm"."last_seen_at" < "p_stale_cutoff"
    RETURNING "cm"."user_id"
  )
  SELECT array_agg("s"."user_id") INTO v_swept_ids FROM swept AS "s";

  IF v_swept_ids IS NULL OR array_length(v_swept_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  v_next_host := v_room."active_host_id";
  IF v_room."active_host_id" = ANY(v_swept_ids) OR v_room."active_host_id" IS NULL THEN
    SELECT "m"."user_id" INTO v_next_host
    FROM "public"."cinema_room_members" AS "m"
    WHERE "m"."room_id" = "p_room_id"
      AND "m"."left_at" IS NULL
      AND "m"."kicked_at" IS NULL
    ORDER BY ("m"."user_id" = v_room."owner_id") DESC, "m"."joined_at" ASC
    LIMIT 1;

    UPDATE "public"."cinema_rooms" AS "cr"
    SET "active_host_id" = v_next_host,
        "updated_at" = "p_now"
    WHERE "cr"."id" = "p_room_id";
  END IF;

  RETURN QUERY
  SELECT unnest(v_swept_ids), v_next_host;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_cinema_admit_member"(
  "p_room_public_id" varchar(36),
  "p_invite_code" varchar(12),
  "p_member_row_id" uuid,
  "p_stale_cutoff" timestamp with time zone,
  "p_now" timestamp with time zone
)
RETURNS TABLE (
  "outcome" text,
  "room_id" uuid,
  "room_public_id" varchar(36),
  "was_already_active" boolean,
  "active_host_id" uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_id uuid := "public"."app_current_user_id"();
  v_room "public"."cinema_rooms"%ROWTYPE;
  v_existing "public"."cinema_room_members"%ROWTYPE;
  v_has_existing boolean := false;
  v_active_count integer := 0;
  v_norm_code text := NULLIF(upper(trim(COALESCE("p_invite_code", ''))), '');
  v_eligible boolean := false;
  v_new_host uuid;
BEGIN
  IF v_actor_id IS NULL THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  IF "p_room_public_id" IS NOT NULL THEN
    SELECT * INTO v_room
    FROM "public"."cinema_rooms" AS "cr"
    WHERE "cr"."public_id" = "p_room_public_id"
      AND "cr"."status" = 'active'
    FOR UPDATE;
  ELSIF v_norm_code IS NOT NULL THEN
    SELECT * INTO v_room
    FROM "public"."cinema_rooms" AS "cr"
    WHERE "cr"."invite_code" = v_norm_code
      AND "cr"."status" = 'active'
    FOR UPDATE;
  ELSE
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  PERFORM "public"."cinema_sweep_stale_members"(v_room."id", "p_stale_cutoff", "p_now");
  SELECT * INTO v_room FROM "public"."cinema_rooms" AS "cr" WHERE "cr"."id" = v_room."id";

  -- Bidirectional block check against room owner.
  IF "public"."app_has_block_between"(v_room."owner_id", v_actor_id) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  -- Check existing membership (including room-scoped kick ban).
  SELECT * INTO v_existing
  FROM "public"."cinema_room_members" AS "cm"
  WHERE "cm"."room_id" = v_room."id" AND "cm"."user_id" = v_actor_id;
  v_has_existing := FOUND;

  IF v_has_existing AND v_existing."kicked_at" IS NOT NULL THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  -- Bidirectional block check against any currently active co-member.
  IF EXISTS (
    SELECT 1
    FROM "public"."cinema_room_members" AS "m"
    WHERE "m"."room_id" = v_room."id"
      AND "m"."left_at" IS NULL
      AND "m"."kicked_at" IS NULL
      AND "m"."user_id" <> v_actor_id
      AND "public"."app_has_block_between"("m"."user_id", v_actor_id)
  ) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  v_eligible :=
    (v_room."owner_id" = v_actor_id)
    OR (v_has_existing AND v_existing."left_at" IS NULL)
    OR (v_norm_code IS NOT NULL AND v_room."invite_code" = v_norm_code)
    OR (v_room."visibility" = 'mutual_friends' AND "public"."app_are_mutual_followers"(v_room."owner_id", v_actor_id));

  IF NOT v_eligible THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::uuid, NULL::varchar(36), false, NULL::uuid;
    RETURN;
  END IF;

  IF v_has_existing AND v_existing."left_at" IS NULL THEN
    UPDATE "public"."cinema_room_members" AS "cm"
    SET "last_seen_at" = "p_now"
    WHERE "cm"."id" = v_existing."id";

    v_new_host := v_room."active_host_id";
    IF v_room."owner_id" = v_actor_id AND v_room."active_host_id" IS DISTINCT FROM v_actor_id THEN
      v_new_host := v_actor_id;
      UPDATE "public"."cinema_rooms" AS "cr"
      SET "active_host_id" = v_new_host, "last_activity_at" = "p_now", "updated_at" = "p_now"
      WHERE "cr"."id" = v_room."id";
    ELSE
      UPDATE "public"."cinema_rooms" AS "cr"
      SET "last_activity_at" = "p_now"
      WHERE "cr"."id" = v_room."id";
    END IF;

    RETURN QUERY SELECT 'ok'::text, v_room."id", v_room."public_id", true, v_new_host;
    RETURN;
  END IF;

  SELECT COUNT(*)::integer INTO v_active_count
  FROM "public"."cinema_room_members" AS "cm"
  WHERE "cm"."room_id" = v_room."id"
    AND "cm"."left_at" IS NULL
    AND "cm"."kicked_at" IS NULL;

  IF v_active_count >= v_room."max_participants" THEN
    RETURN QUERY SELECT 'room_full'::text, v_room."id", v_room."public_id", false, v_room."active_host_id";
    RETURN;
  END IF;

  IF v_has_existing THEN
    UPDATE "public"."cinema_room_members" AS "cm"
    SET "left_at" = NULL,
        "joined_at" = "p_now",
        "last_seen_at" = "p_now",
        "voice_joined" = false,
        "voice_muted" = false,
        "voice_joined_at" = NULL
    WHERE "cm"."id" = v_existing."id";
  ELSE
    INSERT INTO "public"."cinema_room_members" (
      "id", "room_id", "user_id", "joined_at", "last_seen_at",
      "left_at", "kicked_at", "kicked_by_user_id",
      "voice_joined", "voice_muted", "voice_joined_at"
    )
    VALUES (
      "p_member_row_id", v_room."id", v_actor_id, "p_now", "p_now",
      NULL, NULL, NULL,
      false, false, NULL
    );
  END IF;

  v_new_host := v_room."active_host_id";
  IF v_room."owner_id" = v_actor_id OR v_room."active_host_id" IS NULL THEN
    v_new_host := v_actor_id;
  END IF;

  UPDATE "public"."cinema_rooms" AS "cr"
  SET "active_host_id" = v_new_host,
      "last_activity_at" = "p_now",
      "updated_at" = "p_now"
  WHERE "cr"."id" = v_room."id";

  RETURN QUERY SELECT 'ok'::text, v_room."id", v_room."public_id", false, v_new_host;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."cinema_evict_on_block"(
  "p_blocker_id" uuid,
  "p_blocked_id" uuid,
  "p_now" timestamp with time zone
)
RETURNS TABLE (
  "room_id" uuid,
  "room_public_id" varchar(36),
  "evicted_user_public_id" varchar(36),
  "new_active_host_public_id" varchar(36),
  "remaining_member_public_ids" text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rec RECORD;
  v_target_evict uuid;
  v_next_host uuid;
  v_evicted_pub varchar(36);
  v_host_pub varchar(36);
  v_remaining text[];
BEGIN
  FOR v_rec IN
    SELECT "r"."id" AS "rid", "r"."public_id" AS "rpub", "r"."owner_id" AS "owner_id", "r"."active_host_id" AS "active_host_id"
    FROM "public"."cinema_rooms" AS "r"
    WHERE "r"."status" = 'active'
      AND (
        ("r"."owner_id" = "p_blocker_id" AND EXISTS (
          SELECT 1 FROM "public"."cinema_room_members" AS "m"
          WHERE "m"."room_id" = "r"."id" AND "m"."user_id" = "p_blocked_id" AND "m"."left_at" IS NULL AND "m"."kicked_at" IS NULL
        ))
        OR ("r"."owner_id" = "p_blocked_id" AND EXISTS (
          SELECT 1 FROM "public"."cinema_room_members" AS "m"
          WHERE "m"."room_id" = "r"."id" AND "m"."user_id" = "p_blocker_id" AND "m"."left_at" IS NULL AND "m"."kicked_at" IS NULL
        ))
        OR (
          EXISTS (
            SELECT 1 FROM "public"."cinema_room_members" AS "m1"
            WHERE "m1"."room_id" = "r"."id" AND "m1"."user_id" = "p_blocker_id" AND "m1"."left_at" IS NULL AND "m1"."kicked_at" IS NULL
          )
          AND EXISTS (
            SELECT 1 FROM "public"."cinema_room_members" AS "m2"
            WHERE "m2"."room_id" = "r"."id" AND "m2"."user_id" = "p_blocked_id" AND "m2"."left_at" IS NULL AND "m2"."kicked_at" IS NULL
          )
        )
      )
    FOR UPDATE OF "r"
  LOOP
    -- Owner↔guest block evicts the guest; guest↔guest block removes the blocker so guests cannot kick co-guests.
    IF v_rec."owner_id" = "p_blocker_id" THEN
      v_target_evict := "p_blocked_id";
    ELSE
      v_target_evict := "p_blocker_id";
    END IF;

    UPDATE "public"."cinema_room_members" AS "cm"
    SET "left_at" = "p_now",
        "voice_joined" = false,
        "voice_muted" = false,
        "voice_joined_at" = NULL
    WHERE "cm"."room_id" = v_rec."rid"
      AND "cm"."user_id" = v_target_evict
      AND "cm"."left_at" IS NULL;

    v_next_host := v_rec."active_host_id";
    IF v_rec."active_host_id" = v_target_evict THEN
      SELECT "m"."user_id" INTO v_next_host
      FROM "public"."cinema_room_members" AS "m"
      WHERE "m"."room_id" = v_rec."rid"
        AND "m"."left_at" IS NULL
        AND "m"."kicked_at" IS NULL
      ORDER BY ("m"."user_id" = v_rec."owner_id") DESC, "m"."joined_at" ASC
      LIMIT 1;

      UPDATE "public"."cinema_rooms" AS "cr"
      SET "active_host_id" = v_next_host,
          "updated_at" = "p_now"
      WHERE "cr"."id" = v_rec."rid";
    END IF;

    SELECT "u"."public_id" INTO v_evicted_pub FROM "public"."users" AS "u" WHERE "u"."id" = v_target_evict;
    v_host_pub := NULL;
    IF v_next_host IS NOT NULL THEN
      SELECT "u"."public_id" INTO v_host_pub FROM "public"."users" AS "u" WHERE "u"."id" = v_next_host;
    END IF;

    SELECT COALESCE(array_agg("u"."public_id"::text), ARRAY[]::text[]) INTO v_remaining
    FROM "public"."cinema_room_members" AS "m"
    INNER JOIN "public"."users" AS "u" ON "u"."id" = "m"."user_id"
    WHERE "m"."room_id" = v_rec."rid"
      AND "m"."left_at" IS NULL
      AND "m"."kicked_at" IS NULL;

    IF v_evicted_pub IS NOT NULL THEN
      RETURN QUERY SELECT v_rec."rid", v_rec."rpub", v_evicted_pub, v_host_pub, v_remaining;
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."cinema_cleanup_expired_rooms"(
  "p_idle_cutoff" timestamp with time zone,
  "p_purge_cutoff" timestamp with time zone,
  "p_limit" integer
)
RETURNS TABLE (
  "closed_idle_count" integer,
  "purged_ended_count" integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cap integer := LEAST(GREATEST(COALESCE("p_limit", 100), 1), 500);
  v_closed integer := 0;
  v_purged integer := 0;
BEGIN
  WITH idle_targets AS (
    SELECT "id"
    FROM "public"."cinema_rooms"
    WHERE "status" = 'active'
      AND "last_activity_at" < "p_idle_cutoff"
    ORDER BY "last_activity_at" ASC
    LIMIT v_cap
  ),
  closed_rooms AS (
    UPDATE "public"."cinema_rooms" AS "r"
    SET "status" = 'ended',
        "ended_at" = NOW(),
        "updated_at" = NOW(),
        "playback_state" = 'paused'
    FROM idle_targets AS "t"
    WHERE "r"."id" = "t"."id"
    RETURNING "r"."id"
  ),
  closed_members AS (
    UPDATE "public"."cinema_room_members" AS "m"
    SET "left_at" = COALESCE("m"."left_at", NOW()),
        "voice_joined" = false,
        "voice_muted" = false,
        "voice_joined_at" = NULL
    FROM closed_rooms AS "cr"
    WHERE "m"."room_id" = "cr"."id"
      AND "m"."left_at" IS NULL
  )
  SELECT COUNT(*)::integer INTO v_closed FROM closed_rooms;

  WITH purge_targets AS (
    SELECT "id"
    FROM "public"."cinema_rooms"
    WHERE "status" = 'ended'
      AND "ended_at" < "p_purge_cutoff"
    ORDER BY "ended_at" ASC
    LIMIT v_cap
  ),
  deleted_rooms AS (
    DELETE FROM "public"."cinema_rooms" AS "r"
    USING purge_targets AS "pt"
    WHERE "r"."id" = "pt"."id"
    RETURNING "r"."id"
  )
  SELECT COUNT(*)::integer INTO v_purged FROM deleted_rooms;

  RETURN QUERY SELECT v_closed, v_purged;
END;
$$;--> statement-breakpoint
ALTER TABLE "cinema_rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_cinema_rooms_select" ON "cinema_rooms" FOR SELECT USING ("public"."app_can_access_cinema_room"("id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_rooms_insert" ON "cinema_rooms" FOR INSERT WITH CHECK ("owner_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_cinema_rooms_update" ON "cinema_rooms" FOR UPDATE USING ("owner_id" = "public"."app_current_user_id"() OR "public"."app_is_cinema_room_member"("id")) WITH CHECK ("owner_id" = "public"."app_current_user_id"() OR "public"."app_is_cinema_room_member"("id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_rooms_delete" ON "cinema_rooms" FOR DELETE USING ("owner_id" = "public"."app_current_user_id"());--> statement-breakpoint
ALTER TABLE "cinema_room_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_cinema_room_members_select" ON "cinema_room_members" FOR SELECT USING (("user_id" = "public"."app_current_user_id"() OR "public"."app_can_access_cinema_room"("room_id")) AND NOT "public"."app_has_block_between"("user_id", "public"."app_current_user_id"()));--> statement-breakpoint
CREATE POLICY "rls_cinema_room_members_insert" ON "cinema_room_members" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"() AND "public"."app_can_access_cinema_room"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_room_members_update" ON "cinema_room_members" FOR UPDATE USING (("user_id" = "public"."app_current_user_id"() AND "kicked_at" IS NULL) OR "public"."app_is_cinema_room_owner"("room_id")) WITH CHECK (("user_id" = "public"."app_current_user_id"() AND "kicked_at" IS NULL) OR "public"."app_is_cinema_room_owner"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_room_members_delete" ON "cinema_room_members" FOR DELETE USING ("public"."app_is_cinema_room_owner"("room_id"));--> statement-breakpoint
ALTER TABLE "cinema_queue_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_cinema_queue_items_select" ON "cinema_queue_items" FOR SELECT USING ("public"."app_can_access_cinema_room"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_queue_items_insert" ON "cinema_queue_items" FOR INSERT WITH CHECK ("added_by_user_id" = "public"."app_current_user_id"() AND "public"."app_is_cinema_room_member"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_queue_items_update" ON "cinema_queue_items" FOR UPDATE USING ("public"."app_is_cinema_room_member"("room_id")) WITH CHECK ("public"."app_is_cinema_room_member"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_queue_items_delete" ON "cinema_queue_items" FOR DELETE USING ("public"."app_is_cinema_room_member"("room_id"));--> statement-breakpoint
ALTER TABLE "cinema_chat_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_cinema_chat_messages_select" ON "cinema_chat_messages" FOR SELECT USING ("public"."app_is_cinema_room_member"("room_id") AND NOT "public"."app_has_block_between"("sender_id", "public"."app_current_user_id"()));--> statement-breakpoint
CREATE POLICY "rls_cinema_chat_messages_insert" ON "cinema_chat_messages" FOR INSERT WITH CHECK ("sender_id" = "public"."app_current_user_id"() AND "public"."app_is_cinema_room_member"("room_id"));--> statement-breakpoint
CREATE POLICY "rls_cinema_chat_messages_delete" ON "cinema_chat_messages" FOR DELETE USING ("public"."app_is_cinema_room_owner"("room_id"));