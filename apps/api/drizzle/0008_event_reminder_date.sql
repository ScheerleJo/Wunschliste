ALTER TABLE "event" ADD COLUMN "reminder_date" date;--> statement-breakpoint
-- Bisherige „X Tage vorher“ in ein festes Erinnerungsdatum umrechnen
UPDATE "event" SET "reminder_date" = "date" - "reminder_days_before" WHERE "date" IS NOT NULL AND "reminder_days_before" IS NOT NULL;
