-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "DevSessionState" AS ENUM ('DRAFT', 'SPEC_CONFIRMED', 'PLAN_GENERATED', 'PLAN_CONFIRMED', 'CODE_GENERATED', 'CODE_REVIEWED', 'TESTED', 'TEST_CONFIRMED', 'DEPLOYED', 'PUBLISHED', 'PORTAL_MATCHABLE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ArtifactStatus" AS ENUM ('draft', 'confirmed', 'superseded');

-- CreateEnum
CREATE TYPE "CodeVersionStatus" AS ENUM ('generated', 'review_approved', 'review_rejected', 'superseded');

-- CreateEnum
CREATE TYPE "CodeVersionSource" AS ENUM ('generated', 'edited', 'regenerated');

-- CreateEnum
CREATE TYPE "CodeReviewDecision" AS ENUM ('approved', 'rejected');

-- CreateEnum
CREATE TYPE "TestRunStatus" AS ENUM ('queued', 'running', 'passed', 'failed');

-- CreateEnum
CREATE TYPE "TestRunTrigger" AS ENUM ('auto', 'rerun');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('draft', 'active', 'offline');

-- CreateEnum
CREATE TYPE "AppDeploymentStatus" AS ENUM ('pending', 'building', 'migrating', 'starting', 'healthy', 'failed', 'superseded');

-- CreateEnum
CREATE TYPE "AppDeploymentMode" AS ENUM ('deploy', 'rollback');

-- CreateEnum
CREATE TYPE "CapabilityType" AS ENUM ('page', 'tool');

-- CreateEnum
CREATE TYPE "CapabilityStatus" AS ENUM ('draft', 'published', 'deprecated');

-- CreateEnum
CREATE TYPE "CapabilityVersionStatus" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "TodoTaskStatus" AS ENUM ('open', 'done', 'reassigned');

-- CreateEnum
CREATE TYPE "FileObjectStatus" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "ActionConfirmationStatus" AS ENUM ('pending', 'used', 'expired');

-- CreateEnum
CREATE TYPE "AuditResult" AS ENUM ('success', 'failure');

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "csrf_token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "email" TEXT,
    "password_hash" TEXT,
    "display_name" TEXT,
    "department_id" UUID,
    "status" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "departments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tenant_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id","role_id")
);

-- CreateTable
CREATE TABLE "capabilities" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "type" "CapabilityType" NOT NULL,
    "status" "CapabilityStatus" NOT NULL DEFAULT 'draft',
    "application_id" UUID,
    "source" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "capabilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capability_versions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "capability_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "CapabilityVersionStatus" NOT NULL DEFAULT 'draft',
    "deployment_id" UUID,
    "code_version_id" UUID,
    "spec" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "capability_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capability_aliases" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "capability_id" UUID NOT NULL,
    "alias_normalized" TEXT NOT NULL,
    "alias_raw" TEXT NOT NULL,

    CONSTRAINT "capability_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_confirmations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "capability_key" TEXT NOT NULL,
    "params_hash" TEXT NOT NULL,
    "status" "ActionConfirmationStatus" NOT NULL DEFAULT 'pending',
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ,

    CONSTRAINT "action_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "capability_key" TEXT,
    "session_id" UUID,
    "spec_version" INTEGER,
    "plan_version" INTEGER,
    "code_version" TEXT,
    "test_run_id" UUID,
    "deployment_id" UUID,
    "result" "AuditResult",
    "params" JSONB,
    "before_data" JSONB,
    "after_data" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_sessions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "title" TEXT,
    "state" "DevSessionState" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "spec_id" UUID,
    "plan_id" UUID,
    "code_version_id" UUID,
    "test_run_id" UUID,
    "deployment_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "dev_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_messages" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dev_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_specs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "status" "ArtifactStatus" NOT NULL DEFAULT 'draft',
    "content_hash" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "module_specs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_plans" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "spec_id" UUID NOT NULL,
    "spec_version" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "status" "ArtifactStatus" NOT NULL DEFAULT 'draft',
    "content_hash" TEXT NOT NULL,
    "missing_items" JSONB NOT NULL DEFAULT '[]',
    "created_by" UUID NOT NULL,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "design_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_versions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "plan_version" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "template_version" TEXT NOT NULL,
    "source" "CodeVersionSource" NOT NULL,
    "parent_code_version_id" UUID,
    "content_hash" TEXT NOT NULL,
    "diff_ref" TEXT,
    "artifacts" JSONB NOT NULL,
    "status" "CodeVersionStatus" NOT NULL DEFAULT 'generated',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "code_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_version_files" (
    "id" UUID NOT NULL,
    "code_version_id" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "diff_ref" TEXT,

    CONSTRAINT "code_version_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_reviews" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code_version_id" UUID NOT NULL,
    "plan_version" INTEGER NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "acting_role" TEXT,
    "decision" "CodeReviewDecision" NOT NULL,
    "comments" JSONB NOT NULL,
    "diff_hash" TEXT NOT NULL,
    "superseded_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "code_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_runs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code_version_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "status" "TestRunStatus" NOT NULL DEFAULT 'queued',
    "trigger" "TestRunTrigger" NOT NULL,
    "template_version" TEXT NOT NULL,
    "image_version" TEXT NOT NULL,
    "exit_code" INTEGER,
    "failure_reason" TEXT,
    "duration_ms" INTEGER,
    "peak_resources" JSONB,
    "results" JSONB,
    "coverage" JSONB,
    "logs_ref" TEXT,
    "report_id" UUID,
    "started_at" TIMESTAMPTZ,
    "finished_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_reports" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "test_run_id" UUID NOT NULL,
    "code_version_id" UUID NOT NULL,
    "report_ref" TEXT NOT NULL,
    "summary" JSONB NOT NULL,
    "content_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exported_at" TIMESTAMPTZ,

    CONSTRAINT "test_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dev_confirmations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "gate" TEXT NOT NULL,
    "artifact_type" TEXT NOT NULL,
    "artifact_id" UUID NOT NULL,
    "artifact_version" INTEGER NOT NULL,
    "content_hash" TEXT NOT NULL,
    "confirmed_by" UUID NOT NULL,
    "acting_role" TEXT,
    "confirmed_at" TIMESTAMPTZ NOT NULL,
    "comment" TEXT,
    "reassigned_from" UUID,

    CONSTRAINT "dev_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'draft',
    "active_deployment_id" UUID,
    "manifest" JSONB NOT NULL,
    "db_password" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_deployments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "code_version_id" UUID NOT NULL,
    "mode" "AppDeploymentMode" NOT NULL DEFAULT 'deploy',
    "status" "AppDeploymentStatus" NOT NULL DEFAULT 'pending',
    "template_version" TEXT NOT NULL,
    "image_tag" TEXT NOT NULL,
    "runtime" JSONB,
    "error_code" TEXT,
    "error_message" TEXT,
    "logs_ref" TEXT,
    "started_at" TIMESTAMPTZ,
    "finished_at" TIMESTAMPTZ,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_schema_migrations" (
    "app_key" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "applied_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deployment_id" UUID NOT NULL,

    CONSTRAINT "app_schema_migrations_pkey" PRIMARY KEY ("app_key","filename")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "ref_type" TEXT NOT NULL,
    "ref_id" UUID NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "todo_tasks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "ref_type" TEXT NOT NULL,
    "ref_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" "TodoTaskStatus" NOT NULL DEFAULT 'open',
    "due_hint" TEXT,
    "done_at" TIMESTAMPTZ,
    "reassigned_from" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "todo_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_objects" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "root_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "storage_backend" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" BIGINT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "parent_file_id" UUID,
    "ref_type" TEXT,
    "ref_id" UUID,
    "uploaded_by" UUID NOT NULL,
    "status" "FileObjectStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "file_objects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_tenant_user_idx" ON "sessions"("tenant_id", "user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE INDEX "users_tenant_dept_idx" ON "users"("tenant_id", "department_id");

-- CreateIndex
CREATE INDEX "departments_tenant_idx" ON "departments"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_key_key" ON "roles"("tenant_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "capabilities_tenant_id_key_key" ON "capabilities"("tenant_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "capability_versions_capability_id_version_key" ON "capability_versions"("capability_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "capability_aliases_tenant_id_alias_normalized_key" ON "capability_aliases"("tenant_id", "alias_normalized");

-- CreateIndex
CREATE INDEX "action_confirmations_tenant_user_status_idx" ON "action_confirmations"("tenant_id", "user_id", "status");

-- CreateIndex
CREATE INDEX "action_confirmations_expires_idx" ON "action_confirmations"("expires_at");

-- CreateIndex
CREATE INDEX "audit_events_tenant_type_idx" ON "audit_events"("tenant_id", "event_type");

-- CreateIndex
CREATE INDEX "dev_sessions_tenant_creator_at_idx" ON "dev_sessions"("tenant_id", "created_by", "created_at");

-- CreateIndex
CREATE INDEX "dev_sessions_tenant_state_idx" ON "dev_sessions"("tenant_id", "state");

-- CreateIndex
CREATE INDEX "dev_messages_session_idx" ON "dev_messages"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "module_specs_session_id_version_key" ON "module_specs"("session_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "design_plans_session_id_version_key" ON "design_plans"("session_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "code_versions_session_id_version_key" ON "code_versions"("session_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "code_version_files_code_version_id_path_key" ON "code_version_files"("code_version_id", "path");

-- CreateIndex
CREATE INDEX "code_reviews_code_version_idx" ON "code_reviews"("code_version_id");

-- CreateIndex
CREATE INDEX "test_runs_tenant_code_version_idx" ON "test_runs"("tenant_id", "code_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "test_reports_test_run_id_key" ON "test_reports"("test_run_id");

-- CreateIndex
CREATE UNIQUE INDEX "dev_confirmations_session_id_gate_artifact_id_key" ON "dev_confirmations"("session_id", "gate", "artifact_id");

-- CreateIndex
CREATE UNIQUE INDEX "applications_tenant_id_key_key" ON "applications"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "app_deployments_tenant_app_idx" ON "app_deployments"("tenant_id", "application_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_tenant_id_user_id_dedupe_key_key" ON "notifications"("tenant_id", "user_id", "dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_user_id_type_key" ON "notification_preferences"("user_id", "type");

-- CreateIndex
CREATE INDEX "todo_tasks_open_idx" ON "todo_tasks"("tenant_id", "type", "ref_type", "ref_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "file_objects_storage_key_key" ON "file_objects"("storage_key");

-- CreateIndex
CREATE INDEX "file_objects_ref_idx" ON "file_objects"("tenant_id", "ref_type", "ref_id");

-- CreateIndex
CREATE UNIQUE INDEX "file_objects_root_version_key" ON "file_objects"("root_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_tenant_id_key_key" ON "idempotency_keys"("tenant_id", "key");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_versions" ADD CONSTRAINT "capability_versions_capability_id_fkey" FOREIGN KEY ("capability_id") REFERENCES "capabilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_aliases" ADD CONSTRAINT "capability_aliases_capability_id_fkey" FOREIGN KEY ("capability_id") REFERENCES "capabilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_messages" ADD CONSTRAINT "dev_messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_specs" ADD CONSTRAINT "module_specs_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_plans" ADD CONSTRAINT "design_plans_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_versions" ADD CONSTRAINT "code_versions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_version_files" ADD CONSTRAINT "code_version_files_code_version_id_fkey" FOREIGN KEY ("code_version_id") REFERENCES "code_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_reviews" ADD CONSTRAINT "code_reviews_code_version_id_fkey" FOREIGN KEY ("code_version_id") REFERENCES "code_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_code_version_id_fkey" FOREIGN KEY ("code_version_id") REFERENCES "code_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_reports" ADD CONSTRAINT "test_reports_code_version_id_fkey" FOREIGN KEY ("code_version_id") REFERENCES "code_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dev_confirmations" ADD CONSTRAINT "dev_confirmations_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "dev_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_deployments" ADD CONSTRAINT "app_deployments_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

