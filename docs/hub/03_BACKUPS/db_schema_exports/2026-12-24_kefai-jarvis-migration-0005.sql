BEGIN;
--
-- Create model DynamicSection
--
CREATE TABLE "kefai_dynamic_sections" ("id" char(32) NOT NULL PRIMARY KEY, "slug" varchar(120) NOT NULL, "title" varchar(200) NOT NULL, "icon" varchar(80) NOT NULL, "layout_json" text NOT NULL CHECK ((JSON_VALID("layout_json") OR "layout_json" IS NULL)), "sort_order" integer NOT NULL, "is_enabled" bool NOT NULL, "metadata_json" text NOT NULL CHECK ((JSON_VALID("metadata_json") OR "metadata_json" IS NULL)), "created_at" datetime NOT NULL, "updated_at" datetime NOT NULL, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED);
--
-- Create model DynamicWidget
--
CREATE TABLE "kefai_dynamic_widgets" ("id" char(32) NOT NULL PRIMARY KEY, "type" varchar(60) NOT NULL, "title" varchar(200) NOT NULL, "config_json" text NOT NULL CHECK ((JSON_VALID("config_json") OR "config_json" IS NULL)), "data_source_config" text NOT NULL CHECK ((JSON_VALID("data_source_config") OR "data_source_config" IS NULL)), "refresh_policy" varchar(40) NOT NULL, "sort_order" integer NOT NULL, "updated_at" datetime NOT NULL, "section_id" char(32) NOT NULL REFERENCES "kefai_dynamic_sections" ("id") DEFERRABLE INITIALLY DEFERRED, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED);
--
-- Create model AssistantMemory
--
CREATE TABLE "kefai_assistant_memory" ("id" char(32) NOT NULL PRIMARY KEY, "category" varchar(80) NOT NULL, "key" varchar(120) NOT NULL, "value_json" text NOT NULL CHECK ((JSON_VALID("value_json") OR "value_json" IS NULL)), "confidence" real NOT NULL, "source" varchar(80) NOT NULL, "updated_at" datetime NOT NULL, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED, CONSTRAINT "uniq_assistant_memory_key" UNIQUE ("user_id", "category", "key"));
--
-- Create model AutomationFlow
--
CREATE TABLE "kefai_automation_flows" ("id" char(32) NOT NULL PRIMARY KEY, "slug" varchar(120) NOT NULL, "name" varchar(200) NOT NULL, "description" text NOT NULL, "trigger_type" varchar(40) NOT NULL, "trigger_config_json" text NOT NULL CHECK ((JSON_VALID("trigger_config_json") OR "trigger_config_json" IS NULL)), "action_pipeline_json" text NOT NULL CHECK ((JSON_VALID("action_pipeline_json") OR "action_pipeline_json" IS NULL)), "last_run_at" datetime NULL, "status" varchar(30) NOT NULL, "updated_at" datetime NOT NULL, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED, CONSTRAINT "uniq_automation_flow_user_slug" UNIQUE ("user_id", "slug"));
--
-- Create model CommandLog
--
CREATE TABLE "kefai_command_logs" ("id" char(32) NOT NULL PRIMARY KEY, "raw_input" text NOT NULL, "parsed_intent_json" text NOT NULL CHECK ((JSON_VALID("parsed_intent_json") OR "parsed_intent_json" IS NULL)), "executed_tools_json" text NOT NULL CHECK ((JSON_VALID("executed_tools_json") OR "executed_tools_json" IS NULL)), "status" varchar(30) NOT NULL, "latency_ms" integer unsigned NOT NULL CHECK ("latency_ms" >= 0), "created_at" datetime NOT NULL, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED);
--
-- Create index kefai_dynam_user_id_1c8f14_idx on field(s) user, is_enabled, sort_order of model dynamicsection
--
CREATE INDEX "kefai_dynam_user_id_1c8f14_idx" ON "kefai_dynamic_sections" ("user_id", "is_enabled", "sort_order");
--
-- Create constraint uniq_dynamic_section_user_slug on model dynamicsection
--
CREATE TABLE "new__kefai_dynamic_sections" ("id" char(32) NOT NULL PRIMARY KEY, "slug" varchar(120) NOT NULL, "title" varchar(200) NOT NULL, "icon" varchar(80) NOT NULL, "layout_json" text NOT NULL CHECK ((JSON_VALID("layout_json") OR "layout_json" IS NULL)), "sort_order" integer NOT NULL, "is_enabled" bool NOT NULL, "metadata_json" text NOT NULL CHECK ((JSON_VALID("metadata_json") OR "metadata_json" IS NULL)), "created_at" datetime NOT NULL, "updated_at" datetime NOT NULL, "user_id" integer NOT NULL REFERENCES "auth_user" ("id") DEFERRABLE INITIALLY DEFERRED, CONSTRAINT "uniq_dynamic_section_user_slug" UNIQUE ("user_id", "slug"));
INSERT INTO "new__kefai_dynamic_sections" ("id", "slug", "title", "icon", "layout_json", "sort_order", "is_enabled", "metadata_json", "created_at", "updated_at", "user_id") SELECT "id", "slug", "title", "icon", "layout_json", "sort_order", "is_enabled", "metadata_json", "created_at", "updated_at", "user_id" FROM "kefai_dynamic_sections";
DROP TABLE "kefai_dynamic_sections";
ALTER TABLE "new__kefai_dynamic_sections" RENAME TO "kefai_dynamic_sections";
CREATE INDEX "kefai_dynamic_widgets_section_id_b6582a2a" ON "kefai_dynamic_widgets" ("section_id");
CREATE INDEX "kefai_dynamic_widgets_user_id_d96a7868" ON "kefai_dynamic_widgets" ("user_id");
CREATE INDEX "kefai_assistant_memory_category_8beb9510" ON "kefai_assistant_memory" ("category");
CREATE INDEX "kefai_assistant_memory_user_id_438be82f" ON "kefai_assistant_memory" ("user_id");
CREATE INDEX "kefai_automation_flows_slug_35d3401e" ON "kefai_automation_flows" ("slug");
CREATE INDEX "kefai_automation_flows_user_id_beb774d0" ON "kefai_automation_flows" ("user_id");
CREATE INDEX "kefai_command_logs_created_at_7dfa4a81" ON "kefai_command_logs" ("created_at");
CREATE INDEX "kefai_command_logs_user_id_f13796ff" ON "kefai_command_logs" ("user_id");
CREATE INDEX "kefai_comma_user_id_e02c23_idx" ON "kefai_command_logs" ("user_id", "created_at" DESC);
CREATE INDEX "kefai_dynamic_sections_slug_03e74c46" ON "kefai_dynamic_sections" ("slug");
CREATE INDEX "kefai_dynamic_sections_user_id_cf8bb8c4" ON "kefai_dynamic_sections" ("user_id");
CREATE INDEX "kefai_dynam_user_id_1c8f14_idx" ON "kefai_dynamic_sections" ("user_id", "is_enabled", "sort_order");
--
-- Create index kefai_dynam_section_5621f0_idx on field(s) section, sort_order of model dynamicwidget
--
CREATE INDEX "kefai_dynam_section_5621f0_idx" ON "kefai_dynamic_widgets" ("section_id", "sort_order");
COMMIT;
