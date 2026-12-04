CREATE TYPE "public"."diary_image_status" AS ENUM('pending', 'committed');--> statement-breakpoint
CREATE TABLE "diary_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"user_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"tz_iana" varchar(64) NOT NULL,
	"editable_until" timestamp with time zone NOT NULL,
	"ciphertext" text NOT NULL,
	"crypto_header" jsonb NOT NULL,
	"image_count" smallint DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diary_entries_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "chk_diary_entries_image_count_range" CHECK ("diary_entries"."image_count" >= 0 AND "diary_entries"."image_count" <= 6),
	CONSTRAINT "chk_diary_entries_version_positive" CHECK ("diary_entries"."version" >= 1),
	CONSTRAINT "chk_diary_entries_ciphertext_length" CHECK (char_length("diary_entries"."ciphertext") > 0 AND char_length("diary_entries"."ciphertext") <= 131072)
);
--> statement-breakpoint
CREATE TABLE "diary_images" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"entry_id" uuid,
	"user_id" uuid NOT NULL,
	"storage_key" varchar(128) NOT NULL,
	"storage_url" text,
	"ciphertext_size_bytes" integer NOT NULL,
	"ciphertext_sha256" char(64) NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"display_order" smallint,
	"status" "diary_image_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "diary_images_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "diary_images_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "uq_diary_images_entry_slot" UNIQUE("entry_id","display_order") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "chk_diary_images_size_range" CHECK ("diary_images"."ciphertext_size_bytes" > 0 AND "diary_images"."ciphertext_size_bytes" <= 10485824),
	CONSTRAINT "chk_diary_images_dimensions_range" CHECK ("diary_images"."width" > 0 AND "diary_images"."width" <= 8192 AND "diary_images"."height" > 0 AND "diary_images"."height" <= 8192),
	CONSTRAINT "chk_diary_images_status_binding" CHECK (("diary_images"."status" = 'pending' AND "diary_images"."entry_id" IS NULL AND "diary_images"."display_order" IS NULL) OR ("diary_images"."status" = 'committed' AND "diary_images"."entry_id" IS NOT NULL AND "diary_images"."display_order" >= 0 AND "diary_images"."display_order" <= 5))
);
--> statement-breakpoint
CREATE TABLE "diary_storage_deletions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"storage_key" varchar(128) NOT NULL,
	"storage_url" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" varchar(256),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_diary_storage_deletions_attempts_range" CHECK ("diary_storage_deletions"."attempts" >= 0 AND "diary_storage_deletions"."attempts" <= 10)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone" varchar(64);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "diary_entries" ADD CONSTRAINT "diary_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diary_images" ADD CONSTRAINT "diary_images_entry_id_diary_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."diary_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diary_images" ADD CONSTRAINT "diary_images_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_diary_entries_user_date" ON "diary_entries" USING btree ("user_id","entry_date");--> statement-breakpoint
CREATE INDEX "idx_diary_entries_user_date_desc" ON "diary_entries" USING btree ("user_id","entry_date" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_diary_images_pending_gc" ON "diary_images" USING btree ("user_id","created_at") WHERE "diary_images"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_diary_images_entry_order" ON "diary_images" USING btree ("entry_id","display_order") WHERE "diary_images"."entry_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_diary_storage_deletions_due" ON "diary_storage_deletions" USING btree ("next_attempt_at","created_at");--> statement-breakpoint
CREATE INDEX "idx_diary_storage_deletions_user_due" ON "diary_storage_deletions" USING btree ("user_id","next_attempt_at") WHERE "diary_storage_deletions"."user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "diary_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_diary_entries_select" ON "diary_entries" FOR SELECT USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_entries_insert" ON "diary_entries" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_entries_update" ON "diary_entries" FOR UPDATE USING ("user_id" = "public"."app_current_user_id"()) WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_entries_delete" ON "diary_entries" FOR DELETE USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
ALTER TABLE "diary_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_diary_images_select" ON "diary_images" FOR SELECT USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_images_insert" ON "diary_images" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_images_update" ON "diary_images" FOR UPDATE USING ("user_id" = "public"."app_current_user_id"()) WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_images_delete" ON "diary_images" FOR DELETE USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
ALTER TABLE "diary_storage_deletions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_diary_storage_deletions_select" ON "diary_storage_deletions" FOR SELECT USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_storage_deletions_insert" ON "diary_storage_deletions" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_storage_deletions_update" ON "diary_storage_deletions" FOR UPDATE USING ("user_id" = "public"."app_current_user_id"()) WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_diary_storage_deletions_delete" ON "diary_storage_deletions" FOR DELETE USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_enqueue_deletions_on_user_delete"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO "public"."diary_storage_deletions" ("id", "user_id", "storage_key", "storage_url")
  SELECT gen_random_uuid(), NULL, "di"."storage_key", "di"."storage_url"
  FROM "public"."diary_images" AS "di"
  WHERE "di"."user_id" = OLD."id";
  RETURN OLD;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "trg_users_enqueue_diary_storage_deletions"
BEFORE DELETE ON "public"."users"
FOR EACH ROW
EXECUTE FUNCTION "public"."diary_enqueue_deletions_on_user_delete"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_list_expired_pending_images"("p_cutoff" timestamp with time zone, "p_limit" integer)
RETURNS TABLE (
  "id" uuid,
  "storage_key" varchar(128),
  "storage_url" text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT "di"."id", "di"."storage_key", "di"."storage_url"
  FROM "public"."diary_images" AS "di"
  WHERE "di"."status" = 'pending' AND "di"."created_at" < "p_cutoff"
  ORDER BY "di"."created_at" ASC
  LIMIT LEAST(GREATEST(COALESCE("p_limit", 50), 1), 100);
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_delete_pending_image_by_id"("p_id" uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM "public"."diary_images"
  WHERE "id" = "p_id" AND "status" = 'pending';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_list_due_storage_deletions"("p_now" timestamp with time zone, "p_max_attempts" integer, "p_limit" integer)
RETURNS TABLE (
  "id" uuid,
  "storage_key" varchar(128),
  "storage_url" text,
  "attempts" smallint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT "d"."id", "d"."storage_key", "d"."storage_url", "d"."attempts"
  FROM "public"."diary_storage_deletions" AS "d"
  WHERE "d"."next_attempt_at" <= "p_now" AND "d"."attempts" < LEAST(GREATEST(COALESCE("p_max_attempts", 10), 1), 10)
  ORDER BY "d"."next_attempt_at" ASC, "d"."created_at" ASC
  LIMIT LEAST(GREATEST(COALESCE("p_limit", 50), 1), 100);
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_complete_storage_deletion"("p_id" uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM "public"."diary_storage_deletions"
  WHERE "id" = "p_id";
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."diary_fail_storage_deletion"("p_id" uuid, "p_next_attempt_at" timestamp with time zone, "p_last_error" varchar(256))
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  UPDATE "public"."diary_storage_deletions"
  SET
    "attempts" = LEAST("attempts" + 1, 10),
    "next_attempt_at" = "p_next_attempt_at",
    "last_error" = LEFT(COALESCE("p_last_error", 'STORAGE_DELETE_FAILED'), 256)
  WHERE "id" = "p_id";
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;