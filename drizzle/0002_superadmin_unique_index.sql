CREATE UNIQUE INDEX IF NOT EXISTS "user_single_superadmin_idx" ON "user" USING btree ("role") WHERE "user"."role" = 'superadmin';
