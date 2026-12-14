CREATE INDEX "event_group_idx" ON "event" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "profile_guardian_user_idx" ON "profile_guardian" USING btree ("guardian_user_id");--> statement-breakpoint
CREATE INDEX "wish_image_wish_idx" ON "wish_image" USING btree ("wish_id");--> statement-breakpoint
CREATE INDEX "wish_link_wish_idx" ON "wish_link" USING btree ("wish_id");--> statement-breakpoint
CREATE INDEX "wish_visibility_group_idx" ON "wish_visibility" USING btree ("group_id");