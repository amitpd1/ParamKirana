-- Enable PostgreSQL Row-Level Security (RLS) on all store-scoped tables
-- and create trigram search indexes on master_products.
-- Each SQL command is delimited by `-- @statement` so both psql and Prisma seed.ts can run it.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- @statement
CREATE INDEX IF NOT EXISTS idx_master_products_name_en_trgm
  ON master_products USING GIN (name_en gin_trgm_ops);

-- @statement
CREATE INDEX IF NOT EXISTS idx_master_products_name_kn_trgm
  ON master_products USING GIN (name_kn gin_trgm_ops);

-- @statement
CREATE INDEX IF NOT EXISTS idx_master_products_synonyms_gin
  ON master_products USING GIN (synonyms);

-- @statement
GRANT USAGE ON SCHEMA public TO paramkirana_app;

-- @statement
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO paramkirana_app;

-- @statement
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO paramkirana_app;

-- @statement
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

-- @statement
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- @statement
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- @statement
DROP POLICY IF EXISTS tenant_isolation_policy ON audit_logs;

-- @statement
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
