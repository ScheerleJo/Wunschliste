CREATE TABLE "gift_idea" (
	"id" text PRIMARY KEY NOT NULL,
	"author_user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"text" text NOT NULL,
	"url" text,
	"given_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminder_log" (
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"profile_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_log_kind_key_pk" PRIMARY KEY("kind","key")
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "reminder_days_before" integer;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "birth_day" integer;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "birth_month" integer;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "birth_year" integer;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "email_low_wishes" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "email_birthday_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "email_group_birthdays" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "email_event_reminders" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "gift_idea" ADD CONSTRAINT "gift_idea_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gift_idea" ADD CONSTRAINT "gift_idea_profile_id_profile_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_profile_id_profile_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gift_idea_author_idx" ON "gift_idea" USING btree ("author_user_id","profile_id");--> statement-breakpoint
CREATE INDEX "reminder_log_profile_idx" ON "reminder_log" USING btree ("profile_id","kind");--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_birthday_complete" CHECK (("profile"."birth_day" IS NULL) = ("profile"."birth_month" IS NULL) AND ("profile"."birth_year" IS NULL OR "profile"."birth_day" IS NOT NULL));