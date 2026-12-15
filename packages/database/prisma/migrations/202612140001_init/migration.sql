-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CUSTOMER', 'TECHNICIAN', 'ADMIN');

-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('SMARTPHONE', 'LAPTOP');

-- CreateEnum
CREATE TYPE "ShopStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RepairStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'DIAGNOSED', 'QUOTE_PENDING', 'QUOTE_ACCEPTED', 'QUOTE_REJECTED', 'AWAITING_PARTS', 'IN_REPAIR', 'QUALITY_CHECK', 'READY_FOR_HANDOVER', 'COMPLETED', 'CANCELLED', 'UNREPAIRABLE');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('RESERVED', 'RELEASED', 'CONSUMED');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('ADJUST', 'RESERVE', 'RELEASE', 'CONSUME');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PUBLISHED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "Decision" AS ENUM ('REPAIR_RECOMMENDED', 'COMPARE_OPTIONS', 'REPLACEMENT_WORTH_CONSIDERING', 'INSUFFICIENT_INFORMATION');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CUSTOMER',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "passwordHash" TEXT,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "location" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_shops" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "ShopStatus" NOT NULL DEFAULT 'PENDING',
    "deviceTypes" "DeviceType"[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_shops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_verifications" (
    "id" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "details" TEXT NOT NULL,
    "status" "ShopStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "reviewerId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shop_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_members" (
    "id" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shop_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_categories" (
    "id" UUID NOT NULL,
    "type" "DeviceType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "device_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_models" (
    "id" UUID NOT NULL,
    "type" "DeviceType" NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "device_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "modelId" UUID NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "condition" TEXT NOT NULL,
    "serialEncrypted" TEXT,
    "imageKey" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_requests" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "symptoms" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "status" "RepairStatus" NOT NULL DEFAULT 'SUBMITTED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_request_images" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_request_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnoses" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "technicianId" UUID NOT NULL,
    "findings" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "diagnoses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_quotes" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "technicianId" UUID NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'PENDING',
    "laborCost" INTEGER NOT NULL,
    "partsCost" INTEGER NOT NULL,
    "additionalCost" INTEGER NOT NULL,
    "totalCost" INTEGER NOT NULL,
    "estimatedDays" INTEGER NOT NULL,
    "expectedLifeMonths" INTEGER,
    "warrantyDays" INTEGER NOT NULL,
    "warrantyTerms" TEXT,
    "notes" TEXT,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_line_items" (
    "id" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "partId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unitCost" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quote_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_jobs" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_status_history" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "fromStatus" "RepairStatus",
    "toStatus" "RepairStatus" NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_parts" (
    "id" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "consumed" INTEGER NOT NULL DEFAULT 0,
    "unitCost" INTEGER NOT NULL,
    "supplierRef" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_compatibility" (
    "id" UUID NOT NULL,
    "partId" UUID NOT NULL,
    "modelId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "part_compatibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "partId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "jobId" UUID,
    "partId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "type" "MovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_parts_used" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "partId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_parts_used_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "repair_recommendations" (
    "id" UUID NOT NULL,
    "quoteId" UUID NOT NULL,
    "decision" "Decision" NOT NULL,
    "ratio" DOUBLE PRECISION,
    "snapshot" JSONB NOT NULL,
    "version" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "factors" TEXT[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repair_recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_records" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "technicianId" UUID NOT NULL,
    "workPerformed" TEXT NOT NULL,
    "finalCost" INTEGER NOT NULL,
    "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warranties" (
    "id" UUID NOT NULL,
    "serviceRecordId" UUID NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "startDate" TIMESTAMPTZ(3) NOT NULL,
    "endDate" TIMESTAMPTZ(3) NOT NULL,
    "terms" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warranties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "requestId" UUID,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "shopId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" UUID NOT NULL,
    "reason" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_RepairCategoryToRepairShop" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_RepairCategoryToRepairShop_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_active_idx" ON "users"("role", "active");

-- CreateIndex
CREATE UNIQUE INDEX "profiles_userId_key" ON "profiles"("userId");

-- CreateIndex
CREATE INDEX "repair_shops_status_location_idx" ON "repair_shops"("status", "location");

-- CreateIndex
CREATE INDEX "shop_verifications_shopId_createdAt_idx" ON "shop_verifications"("shopId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "shop_members_userId_key" ON "shop_members"("userId");

-- CreateIndex
CREATE INDEX "shop_members_shopId_idx" ON "shop_members"("shopId");

-- CreateIndex
CREATE UNIQUE INDEX "repair_categories_name_key" ON "repair_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "device_categories_type_key" ON "device_categories"("type");

-- CreateIndex
CREATE UNIQUE INDEX "device_models_type_brand_model_key" ON "device_models"("type", "brand", "model");

-- CreateIndex
CREATE INDEX "devices_userId_archivedAt_idx" ON "devices"("userId", "archivedAt");

-- CreateIndex
CREATE INDEX "devices_modelId_idx" ON "devices"("modelId");

-- CreateIndex
CREATE INDEX "repair_requests_shopId_status_updatedAt_idx" ON "repair_requests"("shopId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "repair_requests_userId_status_updatedAt_idx" ON "repair_requests"("userId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "repair_requests_deviceId_idx" ON "repair_requests"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "repair_requests_userId_idempotencyKey_key" ON "repair_requests"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "repair_request_images_key_idx" ON "repair_request_images"("key");

-- CreateIndex
CREATE UNIQUE INDEX "repair_request_images_requestId_key_key" ON "repair_request_images"("requestId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "diagnoses_requestId_key" ON "diagnoses"("requestId");

-- CreateIndex
CREATE INDEX "repair_quotes_requestId_status_idx" ON "repair_quotes"("requestId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "quote_line_items_quoteId_partId_key" ON "quote_line_items"("quoteId", "partId");

-- CreateIndex
CREATE UNIQUE INDEX "repair_jobs_requestId_key" ON "repair_jobs"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "repair_jobs_quoteId_key" ON "repair_jobs"("quoteId");

-- CreateIndex
CREATE INDEX "repair_status_history_requestId_createdAt_idx" ON "repair_status_history"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "repair_status_history_toStatus_createdAt_idx" ON "repair_status_history"("toStatus", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_parts_shopId_updatedAt_idx" ON "inventory_parts"("shopId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_parts_shopId_sku_key" ON "inventory_parts"("shopId", "sku");

-- CreateIndex
CREATE INDEX "part_compatibility_modelId_idx" ON "part_compatibility"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "part_compatibility_partId_modelId_key" ON "part_compatibility"("partId", "modelId");

-- CreateIndex
CREATE INDEX "inventory_reservations_partId_status_idx" ON "inventory_reservations"("partId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_jobId_partId_key" ON "inventory_reservations"("jobId", "partId");

-- CreateIndex
CREATE INDEX "inventory_movements_partId_createdAt_idx" ON "inventory_movements"("partId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_jobId_partId_type_key" ON "inventory_movements"("jobId", "partId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "repair_parts_used_jobId_partId_key" ON "repair_parts_used"("jobId", "partId");

-- CreateIndex
CREATE INDEX "repair_recommendations_quoteId_createdAt_idx" ON "repair_recommendations"("quoteId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "service_records_jobId_key" ON "service_records"("jobId");

-- CreateIndex
CREATE INDEX "service_records_completedAt_idx" ON "service_records"("completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "warranties_serviceRecordId_key" ON "warranties"("serviceRecordId");

-- CreateIndex
CREATE INDEX "warranties_endDate_idx" ON "warranties"("endDate");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_createdAt_idx" ON "notifications"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_requestId_idx" ON "notifications"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_jobId_key" ON "reviews"("jobId");

-- CreateIndex
CREATE INDEX "reviews_shopId_status_createdAt_idx" ON "reviews"("shopId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "disputes_requestId_resolvedAt_idx" ON "disputes"("requestId", "resolvedAt");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entityId_idx" ON "audit_logs"("entity", "entityId");

-- CreateIndex
CREATE INDEX "_RepairCategoryToRepairShop_B_index" ON "_RepairCategoryToRepairShop"("B");

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_verifications" ADD CONSTRAINT "shop_verifications_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "repair_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_verifications" ADD CONSTRAINT "shop_verifications_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_members" ADD CONSTRAINT "shop_members_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "repair_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_members" ADD CONSTRAINT "shop_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_models" ADD CONSTRAINT "device_models_type_fkey" FOREIGN KEY ("type") REFERENCES "device_categories"("type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "device_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "repair_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_requests" ADD CONSTRAINT "repair_requests_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "repair_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_request_images" ADD CONSTRAINT "repair_request_images_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnoses" ADD CONSTRAINT "diagnoses_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_quotes" ADD CONSTRAINT "repair_quotes_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_quotes" ADD CONSTRAINT "repair_quotes_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_line_items" ADD CONSTRAINT "quote_line_items_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "repair_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_line_items" ADD CONSTRAINT "quote_line_items_partId_fkey" FOREIGN KEY ("partId") REFERENCES "inventory_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_jobs" ADD CONSTRAINT "repair_jobs_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_jobs" ADD CONSTRAINT "repair_jobs_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "repair_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_status_history" ADD CONSTRAINT "repair_status_history_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_status_history" ADD CONSTRAINT "repair_status_history_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_parts" ADD CONSTRAINT "inventory_parts_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "repair_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_compatibility" ADD CONSTRAINT "part_compatibility_partId_fkey" FOREIGN KEY ("partId") REFERENCES "inventory_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_compatibility" ADD CONSTRAINT "part_compatibility_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "device_models"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_partId_fkey" FOREIGN KEY ("partId") REFERENCES "inventory_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "repair_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_partId_fkey" FOREIGN KEY ("partId") REFERENCES "inventory_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_parts_used" ADD CONSTRAINT "repair_parts_used_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_parts_used" ADD CONSTRAINT "repair_parts_used_partId_fkey" FOREIGN KEY ("partId") REFERENCES "inventory_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_recommendations" ADD CONSTRAINT "repair_recommendations_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "repair_quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranties" ADD CONSTRAINT "warranties_serviceRecordId_fkey" FOREIGN KEY ("serviceRecordId") REFERENCES "service_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "repair_shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "repair_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RepairCategoryToRepairShop" ADD CONSTRAINT "_RepairCategoryToRepairShop_A_fkey" FOREIGN KEY ("A") REFERENCES "repair_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_RepairCategoryToRepairShop" ADD CONSTRAINT "_RepairCategoryToRepairShop_B_fkey" FOREIGN KEY ("B") REFERENCES "repair_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Invariants that cannot be represented by Prisma's schema language.
CREATE UNIQUE INDEX "repair_quotes_single_accepted" ON "repair_quotes"("requestId") WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX "disputes_one_open" ON disputes ("requestId") WHERE "resolvedAt" IS NULL;
ALTER TABLE "repair_quotes" ADD CONSTRAINT "quote_amounts" CHECK (
  "laborCost" >= 0 AND "partsCost" >= 0 AND "additionalCost" >= 0 AND
  "totalCost" = "laborCost" + "partsCost" + "additionalCost" AND
  "estimatedDays" > 0 AND "warrantyDays" >= 0 AND
  ("warrantyDays" = 0 OR COALESCE(length(trim("warrantyTerms")), 0) > 0)
);
ALTER TABLE "inventory_parts" ADD CONSTRAINT "stock_bounds" CHECK (
  "reserved" >= 0 AND "reserved" <= "onHand" AND "consumed" >= 0 AND "unitCost" >= 0
);
ALTER TABLE "quote_line_items" ADD CONSTRAINT "valid_line" CHECK ("quantity" > 0 AND "unitCost" >= 0);
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "positive_hold" CHECK ("quantity" > 0);
ALTER TABLE "repair_parts_used" ADD CONSTRAINT "positive_usage" CHECK ("quantity" > 0);
ALTER TABLE "inventory_movements" ADD CONSTRAINT "movement_type" CHECK (
  ("type" = 'ADJUST' AND "jobId" IS NULL) OR
  ("type" <> 'ADJUST' AND "jobId" IS NOT NULL AND quantity > 0)
);
ALTER TABLE "service_records" ADD CONSTRAINT "non_negative_final_cost" CHECK ("finalCost" >= 0);
ALTER TABLE "reviews" ADD CONSTRAINT "review_scale" CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE "warranties" ADD CONSTRAINT "valid_warranty" CHECK (
  "durationDays" > 0 AND "endDate" > "startDate" AND length(trim(terms)) > 0
);

-- Reference data is independent of the opt-in fictional demo seed.
INSERT INTO device_categories (id, type, "updatedAt")
SELECT gen_random_uuid(), type, CURRENT_TIMESTAMP FROM unnest(enum_range(NULL::"DeviceType")) AS type;
INSERT INTO repair_categories (id, name, "updatedAt")
SELECT gen_random_uuid(), name, CURRENT_TIMESTAMP FROM unnest(
  ARRAY['Battery', 'Display', 'Charging', 'Camera', 'Keyboard', 'Audio', 'Storage', 'Software', 'Water damage', 'Other']
) AS name;
