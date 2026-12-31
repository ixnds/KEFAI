BEGIN;
--
-- Create model InBriefingState
--
CREATE TABLE "kefai_inbriefing_state" ("id" integer NOT NULL PRIMARY KEY AUTOINCREMENT, "briefing_json" text NOT NULL CHECK ((JSON_VALID("briefing_json") OR "briefing_json" IS NULL)), "kab_json" text NOT NULL CHECK ((JSON_VALID("kab_json") OR "kab_json" IS NULL)), "updated_at" datetime NOT NULL, "user_id" integer NOT NULL UNIQUE REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED);
COMMIT;
