-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'OWNER', 'STAFF', 'ADMIN');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('LOGIN', 'CHECKOUT');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('WEB', 'ANDROID', 'IOS');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('PRIVACY_POLICY', 'STORE_TERMS', 'WHATSAPP_UPDATES', 'AI_ASSISTANT');

-- CreateEnum
CREATE TYPE "StoreVertical" AS ENUM ('GROCERY', 'PRODUCE', 'BAKERY', 'STATIONERY', 'HARDWARE', 'APPAREL', 'ELECTRONICS', 'GENERAL');

-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('DRAFT', 'PENDING_VERIFICATION', 'LIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "UnitType" AS ENUM ('PACKED', 'LOOSE_WEIGHT', 'LOOSE_VOLUME', 'PIECE', 'VARIANT');

-- CreateEnum
CREATE TYPE "MasterProductStatus" AS ENUM ('ACTIVE', 'MERGED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "ProductReviewStatus" AS ENUM ('APPROVED', 'PENDING_REVIEW', 'REJECTED');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PLACED', 'ACCEPTED', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'REJECTED', 'DECLINED_TIMEOUT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('DELIVERY', 'PICKUP');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'UPI_DIRECT');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'RECEIVED');

-- CreateEnum
CREATE TYPE "OrderRoutingMode" AS ENUM ('DIRECT', 'ASSOCIATE_FALLBACK', 'SPLIT_FULFILLMENT');

-- CreateEnum
CREATE TYPE "OrderItemStatus" AS ENUM ('ACTIVE', 'UNAVAILABLE_REMOVED', 'QUANTITY_ADJUSTED');

-- CreateEnum
CREATE TYPE "OrderActorType" AS ENUM ('CUSTOMER', 'OWNER', 'STAFF', 'SYSTEM', 'DELIVERY_HELPER');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('FCM', 'SMS', 'WHATSAPP', 'VOICE_CALL');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('OWNER', 'ADMIN', 'OWNER_AGENT_ASSISTED', 'SYSTEM');

-- CreateEnum
CREATE TYPE "FlagScopeType" AS ENUM ('CITY', 'STORE');

-- CreateEnum
CREATE TYPE "AdPageType" AS ENUM ('STORE_HOME', 'CATEGORY', 'SEARCH', 'CART', 'ORDER_CONFIRMED');

-- CreateEnum
CREATE TYPE "AdEventType" AS ENUM ('IMPRESSION', 'VIEWABLE', 'CLICK', 'ADD_TO_CART', 'ATTRIBUTED_ORDER');

-- CreateEnum
CREATE TYPE "StoreAssociationStatus" AS ENUM ('ACTIVE', 'PAUSED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "is_age_verified_18" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "purpose" "OtpPurpose" NOT NULL DEFAULT 'LOGIN',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "ip_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "fcm_token" TEXT,
    "platform" "DevicePlatform" NOT NULL DEFAULT 'WEB',
    "ram_mb" INTEGER,
    "android_api_level" INTEGER,
    "abi" TEXT,
    "manufacturer" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "store_id" UUID,
    "purpose" "ConsentPurpose" NOT NULL,
    "version" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "granted" BOOLEAN NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "vertical" "StoreVertical" NOT NULL DEFAULT 'GROCERY',
    "name_en" TEXT NOT NULL,
    "name_kn" TEXT NOT NULL,
    "icon_url" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_restricted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "master_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_products" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "vertical" "StoreVertical" NOT NULL DEFAULT 'GROCERY',
    "brand" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_kn" TEXT NOT NULL,
    "synonyms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "unit_type" "UnitType" NOT NULL DEFAULT 'PACKED',
    "variant_group_id" UUID,
    "variant_label" TEXT,
    "attributes_json" JSONB,
    "pack_size_label" TEXT NOT NULL,
    "mrp_paise" INTEGER NOT NULL,
    "barcodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "image_url" TEXT,
    "gst_rate_bps" INTEGER,
    "hsn_code" TEXT,
    "fssai_category" TEXT,
    "manufacturer" TEXT,
    "packer" TEXT,
    "country_of_origin" TEXT NOT NULL DEFAULT 'India',
    "net_quantity_label" TEXT NOT NULL,
    "is_restricted" BOOLEAN NOT NULL DEFAULT false,
    "status" "MasterProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "master_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "default_value" JSONB NOT NULL,
    "kill_switch" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flag_overrides" (
    "id" UUID NOT NULL,
    "flag_id" UUID NOT NULL,
    "scope_type" "FlagScopeType" NOT NULL,
    "scope_id" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feature_flag_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_slots" (
    "id" UUID NOT NULL,
    "slot_key" TEXT NOT NULL,
    "page_type" "AdPageType" NOT NULL,
    "max_per_page" INTEGER NOT NULL DEFAULT 1,
    "house_only" BOOLEAN NOT NULL DEFAULT true,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_events" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "slot_key" TEXT NOT NULL,
    "campaign_id" TEXT,
    "event_type" "AdEventType" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Home',
    "address_line" TEXT NOT NULL,
    "landmark" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "custom_domain" TEXT,
    "vertical" "StoreVertical" NOT NULL DEFAULT 'GROCERY',
    "name" TEXT NOT NULL,
    "tagline" TEXT,
    "logo_url" TEXT,
    "banner_url" TEXT,
    "theme_palette_key" TEXT NOT NULL DEFAULT 'emerald',
    "owner_user_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "whatsapp_number" TEXT,
    "whatsapp_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "address_line" TEXT NOT NULL,
    "landmark" TEXT,
    "city" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "fssai_number" TEXT,
    "upi_id" TEXT,
    "upi_payee_name" TEXT,
    "status" "StoreStatus" NOT NULL DEFAULT 'DRAFT',
    "is_open_now" BOOLEAN NOT NULL DEFAULT true,
    "hours_json" JSONB NOT NULL DEFAULT '{}',
    "supports_pickup" BOOLEAN NOT NULL DEFAULT true,
    "supports_delivery" BOOLEAN NOT NULL DEFAULT true,
    "delivery_pincodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "min_order_paise" INTEGER NOT NULL DEFAULT 0,
    "delivery_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "free_delivery_above_paise" INTEGER,
    "default_language" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_associations" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "associate_store_id" UUID NOT NULL,
    "priority_order" INTEGER NOT NULL DEFAULT 1,
    "status" "StoreAssociationStatus" NOT NULL DEFAULT 'ACTIVE',
    "referral_share_bps" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_associations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_products" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "master_product_id" UUID,
    "custom_name_en" TEXT,
    "custom_name_kn" TEXT,
    "custom_image_url" TEXT,
    "category_id" UUID NOT NULL,
    "price_paise" INTEGER NOT NULL,
    "mrp_paise" INTEGER NOT NULL,
    "unit_type" "UnitType" NOT NULL DEFAULT 'PACKED',
    "weight_steps_grams" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "attributes_json" JSONB,
    "in_stock" BOOLEAN NOT NULL DEFAULT true,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "review_status" "ProductReviewStatus" NOT NULL DEFAULT 'APPROVED',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_customers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "is_blocked" BOOLEAN NOT NULL DEFAULT false,
    "order_count" INTEGER NOT NULL DEFAULT 0,
    "last_order_at" TIMESTAMPTZ(3),

    CONSTRAINT "store_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carts" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "user_id" UUID,
    "session_token" TEXT,
    "fulfillment_type" "FulfillmentType" NOT NULL DEFAULT 'PICKUP',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" UUID NOT NULL,
    "cart_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "store_product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "selected_weight_grams" INTEGER,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "store_id" UUID NOT NULL,
    "origin_store_id" UUID,
    "parent_order_id" UUID,
    "routing_mode" "OrderRoutingMode" NOT NULL DEFAULT 'DIRECT',
    "customer_user_id" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PLACED',
    "fulfillment_type" "FulfillmentType" NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "subtotal_paise" INTEGER NOT NULL,
    "delivery_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "total_paise" INTEGER NOT NULL,
    "address_snapshot_json" JSONB,
    "pickup_code" TEXT,
    "estimated_ready_minutes" INTEGER,
    "customer_note" TEXT,
    "delivery_helper_token_hash" TEXT,
    "delivery_link_expires_at" TIMESTAMPTZ(3),
    "placed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "store_product_id" UUID NOT NULL,
    "name_snapshot_en" TEXT NOT NULL,
    "name_snapshot_kn" TEXT,
    "unit_price_paise" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "weight_grams" INTEGER,
    "line_total_paise" INTEGER NOT NULL,
    "status" "OrderItemStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "from_status" "OrderStatus",
    "to_status" "OrderStatus" NOT NULL,
    "actor_user_id" UUID,
    "actor_type" "OrderActorType" NOT NULL,
    "reason" TEXT,
    "metadata_json" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_records" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount_paise" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "confirmed_by_user_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_logs" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "order_id" UUID,
    "channel" "MessageChannel" NOT NULL,
    "template_key" TEXT NOT NULL,
    "recipient_masked" TEXT NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'QUEUED',
    "provider_message_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "store_id" UUID,
    "actor_user_id" UUID,
    "actor_type" "AuditActorType" NOT NULL,
    "action" TEXT NOT NULL,
    "tool_name" TEXT,
    "agent_action_id" TEXT,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "before_json" JSONB,
    "after_json" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE INDEX "otp_challenges_phone_created_at_idx" ON "otp_challenges"("phone", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_sessions_token_hash_key" ON "refresh_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_sessions_user_id_device_id_idx" ON "refresh_sessions"("user_id", "device_id");

-- CreateIndex
CREATE INDEX "consent_records_user_id_purpose_idx" ON "consent_records"("user_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "master_categories_slug_key" ON "master_categories"("slug");

-- CreateIndex
CREATE INDEX "master_products_category_id_status_idx" ON "master_products"("category_id", "status");

-- CreateIndex
CREATE INDEX "master_products_vertical_idx" ON "master_products"("vertical");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flags_key_key" ON "feature_flags"("key");

-- CreateIndex
CREATE UNIQUE INDEX "feature_flag_overrides_flag_id_scope_type_scope_id_key" ON "feature_flag_overrides"("flag_id", "scope_type", "scope_id");

-- CreateIndex
CREATE UNIQUE INDEX "ad_slots_slot_key_key" ON "ad_slots"("slot_key");

-- CreateIndex
CREATE INDEX "ad_events_store_id_created_at_idx" ON "ad_events"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_addresses_user_id_idx" ON "customer_addresses"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "stores_slug_key" ON "stores"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "stores_custom_domain_key" ON "stores"("custom_domain");

-- CreateIndex
CREATE INDEX "stores_pincode_status_idx" ON "stores"("pincode", "status");

-- CreateIndex
CREATE INDEX "stores_city_status_idx" ON "stores"("city", "status");

-- CreateIndex
CREATE UNIQUE INDEX "store_associations_store_id_associate_store_id_key" ON "store_associations"("store_id", "associate_store_id");

-- CreateIndex
CREATE INDEX "store_products_store_id_in_stock_category_id_idx" ON "store_products"("store_id", "in_stock", "category_id");

-- CreateIndex
CREATE INDEX "store_products_store_id_updated_at_idx" ON "store_products"("store_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "store_products_store_id_master_product_id_key" ON "store_products"("store_id", "master_product_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_customers_store_id_user_id_key" ON "store_customers"("store_id", "user_id");

-- CreateIndex
CREATE INDEX "carts_store_id_user_id_idx" ON "carts"("store_id", "user_id");

-- CreateIndex
CREATE INDEX "cart_items_store_id_cart_id_idx" ON "cart_items"("store_id", "cart_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE INDEX "orders_store_id_status_placed_at_idx" ON "orders"("store_id", "status", "placed_at");

-- CreateIndex
CREATE INDEX "orders_customer_user_id_placed_at_idx" ON "orders"("customer_user_id", "placed_at");

-- CreateIndex
CREATE INDEX "orders_parent_order_id_idx" ON "orders"("parent_order_id");

-- CreateIndex
CREATE INDEX "order_items_store_id_order_id_idx" ON "order_items"("store_id", "order_id");

-- CreateIndex
CREATE INDEX "order_events_store_id_order_id_created_at_idx" ON "order_events"("store_id", "order_id", "created_at");

-- CreateIndex
CREATE INDEX "payment_records_store_id_order_id_idx" ON "payment_records"("store_id", "order_id");

-- CreateIndex
CREATE INDEX "message_logs_store_id_order_id_idx" ON "message_logs"("store_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_agent_action_id_key" ON "audit_logs"("agent_action_id");

-- CreateIndex
CREATE INDEX "audit_logs_store_id_created_at_idx" ON "audit_logs"("store_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_type_created_at_idx" ON "audit_logs"("actor_type", "created_at");

-- AddForeignKey
ALTER TABLE "refresh_sessions" ADD CONSTRAINT "refresh_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "master_products" ADD CONSTRAINT "master_products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "master_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flag_overrides" ADD CONSTRAINT "feature_flag_overrides_flag_id_fkey" FOREIGN KEY ("flag_id") REFERENCES "feature_flags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_associations" ADD CONSTRAINT "store_associations_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_associations" ADD CONSTRAINT "store_associations_associate_store_id_fkey" FOREIGN KEY ("associate_store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_master_product_id_fkey" FOREIGN KEY ("master_product_id") REFERENCES "master_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_products" ADD CONSTRAINT "store_products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "master_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customers" ADD CONSTRAINT "store_customers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_customers" ADD CONSTRAINT "store_customers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_store_product_id_fkey" FOREIGN KEY ("store_product_id") REFERENCES "store_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_store_product_id_fkey" FOREIGN KEY ("store_product_id") REFERENCES "store_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- PostgreSQL Row-Level Security (RLS) Policies & Trigram Search Indexes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_master_products_name_en_trgm
  ON master_products USING GIN (name_en gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_master_products_name_kn_trgm
  ON master_products USING GIN (name_kn gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_master_products_synonyms_gin
  ON master_products USING GIN (synonyms);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paramkirana_app') THEN
    GRANT USAGE ON SCHEMA public TO paramkirana_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO paramkirana_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO paramkirana_app;
  END IF;
END
$$;

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'store_products',
    'store_customers',
    'carts',
    'cart_items',
    'orders',
    'order_items',
    'order_events',
    'payment_records',
    'message_logs',
    'store_associations',
    'ad_events'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
         USING (
           current_setting(''app.bypass_rls'', true) = ''true''
           OR store_id = NULLIF(current_setting(''app.store_id'', true), '''')::uuid
         )
         WITH CHECK (
           current_setting(''app.bypass_rls'', true) = ''true''
           OR store_id = NULLIF(current_setting(''app.store_id'', true), '''')::uuid
         );',
      tbl
    );
  END LOOP;
END
$$;

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON audit_logs;
CREATE POLICY tenant_isolation_policy ON audit_logs
  USING (
    current_setting('app.bypass_rls', true) = 'true'
    OR (
      store_id IS NOT NULL
      AND store_id = NULLIF(current_setting('app.store_id', true), '')::uuid
    )
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'true'
    OR (
      store_id IS NOT NULL
      AND store_id = NULLIF(current_setting('app.store_id', true), '')::uuid
    )
  );
