-- Partial index so GET /api/lgus reads ONLY active LGUs (~a handful of rows)
-- instead of scanning all 1,634 rows on every Cloudflare edge cache miss.
CREATE INDEX IF NOT EXISTS idx_lgus_active ON lgus(admin_status) WHERE admin_status = 'active';
