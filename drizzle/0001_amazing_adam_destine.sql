ALTER TYPE "public"."user_role" ADD VALUE 'superadmin';--> statement-breakpoint
CREATE UNIQUE INDEX "user_single_superadmin_idx" ON "user" USING btree ("role") WHERE "user"."role" = 'superadmin';