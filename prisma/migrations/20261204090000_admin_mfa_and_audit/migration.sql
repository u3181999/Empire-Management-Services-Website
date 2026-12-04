-- Adds two-factor sign-in fields for admins and an admin activity log. Additive only: no existing data changes.
ALTER TABLE "admins" ADD COLUMN "totpSecret" TEXT,
ADD COLUMN "totpEnabledAt" TIMESTAMP(3),
ADD COLUMN "lastTotpStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "recoveryCodes" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "admin_audit" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "ipHash" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_audit_createdAt_idx" ON "admin_audit"("createdAt");
