-- Enable PostgreSQL Row-Level Security (RLS) on all store-scoped tables
-- and create trigram search indexes on master_products.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram search indexes for English & Kannada fuzzy catalog search
CREATE INDEX IF NOT EXISTS idx_master_products_name_en_trgm
  ON master_products USING GIN (name_en gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_master_products_name_kn_trgm
  ON master_products USING GIN (name_kn gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_master_products_synonyms_gin
  ON master_products USING GIN (synonyms);

-- Ensure restricted app role has CRUD grants on all current tables
GRANT USAGE ON SCHEMA public TO paramkirana_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO paramkirana_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO paramkirana_app;

-- Apply strict tenant isolation RLS policies on every store-scoped table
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
    'store_associations'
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

-- Audit logs: allow system bypass OR matching store_id when store_id is set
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
