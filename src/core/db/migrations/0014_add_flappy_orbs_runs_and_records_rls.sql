CREATE TYPE "public"."flappy_orbs_map" AS ENUM('city', 'ocean', 'beach', 'forest', 'mountain', 'desert', 'snowy_valley', 'countryside', 'meadow', 'flower_field', 'christmas');--> statement-breakpoint
CREATE TYPE "public"."flappy_orbs_run_status" AS ENUM('in_progress', 'completed', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."flappy_orbs_skin" AS ENUM('rainbow_prism', 'magma_core', 'aqua_droplet', 'cosmic_void', 'neon_pulse', 'frost_crystal', 'solar_flare', 'emerald_spirit', 'sakura_pearl', 'holiday_ornament');--> statement-breakpoint
CREATE TABLE "flappy_orbs_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"best_score" integer NOT NULL,
	"best_obstacles" integer DEFAULT 0 NOT NULL,
	"best_stars" integer DEFAULT 0 NOT NULL,
	"best_map_id" "flappy_orbs_map" NOT NULL,
	"best_skin_id" "flappy_orbs_skin" NOT NULL,
	"games_played" integer DEFAULT 1 NOT NULL,
	"total_stars_collected" integer DEFAULT 0 NOT NULL,
	"best_run_id" uuid,
	"achieved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_flappy_orbs_records_best_score_non_negative" CHECK ("flappy_orbs_records"."best_score" >= 0),
	CONSTRAINT "chk_flappy_orbs_records_best_obstacles_non_negative" CHECK ("flappy_orbs_records"."best_obstacles" >= 0),
	CONSTRAINT "chk_flappy_orbs_records_best_stars_non_negative" CHECK ("flappy_orbs_records"."best_stars" >= 0),
	CONSTRAINT "chk_flappy_orbs_records_best_score_sum" CHECK ("flappy_orbs_records"."best_score" = "flappy_orbs_records"."best_obstacles" + "flappy_orbs_records"."best_stars"),
	CONSTRAINT "chk_flappy_orbs_records_games_played_positive" CHECK ("flappy_orbs_records"."games_played" >= 1),
	CONSTRAINT "chk_flappy_orbs_records_total_stars_non_negative" CHECK ("flappy_orbs_records"."total_stars_collected" >= 0)
);
--> statement-breakpoint
CREATE TABLE "flappy_orbs_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"public_id" varchar(36) NOT NULL,
	"user_id" uuid NOT NULL,
	"map_id" "flappy_orbs_map" NOT NULL,
	"skin_id" "flappy_orbs_skin" NOT NULL,
	"seed" integer NOT NULL,
	"status" "flappy_orbs_run_status" DEFAULT 'in_progress' NOT NULL,
	"score" integer,
	"obstacles_passed" integer,
	"stars_collected" integer,
	"duration_ms" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "flappy_orbs_runs_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "chk_flappy_orbs_runs_seed_range" CHECK ("flappy_orbs_runs"."seed" >= 1 AND "flappy_orbs_runs"."seed" <= 2147483647),
	CONSTRAINT "chk_flappy_orbs_runs_score_non_negative" CHECK ("flappy_orbs_runs"."score" IS NULL OR "flappy_orbs_runs"."score" >= 0),
	CONSTRAINT "chk_flappy_orbs_runs_obstacles_non_negative" CHECK ("flappy_orbs_runs"."obstacles_passed" IS NULL OR "flappy_orbs_runs"."obstacles_passed" >= 0),
	CONSTRAINT "chk_flappy_orbs_runs_stars_non_negative" CHECK ("flappy_orbs_runs"."stars_collected" IS NULL OR "flappy_orbs_runs"."stars_collected" >= 0),
	CONSTRAINT "chk_flappy_orbs_runs_duration_non_negative" CHECK ("flappy_orbs_runs"."duration_ms" IS NULL OR "flappy_orbs_runs"."duration_ms" >= 0),
	CONSTRAINT "chk_flappy_orbs_runs_score_sum" CHECK ("flappy_orbs_runs"."score" IS NULL OR ("flappy_orbs_runs"."obstacles_passed" IS NOT NULL AND "flappy_orbs_runs"."stars_collected" IS NOT NULL AND "flappy_orbs_runs"."score" = "flappy_orbs_runs"."obstacles_passed" + "flappy_orbs_runs"."stars_collected"))
);
--> statement-breakpoint
ALTER TABLE "flappy_orbs_records" ADD CONSTRAINT "flappy_orbs_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flappy_orbs_records" ADD CONSTRAINT "flappy_orbs_records_best_run_id_flappy_orbs_runs_id_fk" FOREIGN KEY ("best_run_id") REFERENCES "public"."flappy_orbs_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flappy_orbs_runs" ADD CONSTRAINT "flappy_orbs_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_flappy_orbs_records_user" ON "flappy_orbs_records" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_flappy_orbs_records_leaderboard" ON "flappy_orbs_records" USING btree ("best_score" DESC NULLS LAST,"achieved_at");--> statement-breakpoint
CREATE INDEX "idx_flappy_orbs_runs_user_started" ON "flappy_orbs_runs" USING btree ("user_id","status","started_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "flappy_orbs_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_runs_select" ON "flappy_orbs_runs" FOR SELECT USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_runs_insert" ON "flappy_orbs_runs" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_runs_update" ON "flappy_orbs_runs" FOR UPDATE USING ("user_id" = "public"."app_current_user_id"()) WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_runs_delete" ON "flappy_orbs_runs" FOR DELETE USING ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
ALTER TABLE "flappy_orbs_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_records_select" ON "flappy_orbs_records" FOR SELECT USING ("public"."app_current_user_id"() IS NOT NULL);--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_records_insert" ON "flappy_orbs_records" FOR INSERT WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_records_update" ON "flappy_orbs_records" FOR UPDATE USING ("user_id" = "public"."app_current_user_id"()) WITH CHECK ("user_id" = "public"."app_current_user_id"());--> statement-breakpoint
CREATE POLICY "rls_flappy_orbs_records_delete" ON "flappy_orbs_records" FOR DELETE USING ("user_id" = "public"."app_current_user_id"());