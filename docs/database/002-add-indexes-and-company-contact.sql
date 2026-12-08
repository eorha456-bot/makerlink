-- Incremental migration for existing MakerLink databases created before index & contact updates.
-- Note: On Railway deployment, apps/api/src/config/database-bootstrap.js applies these checks idempotently.

ALTER TABLE companies
  ADD COLUMN contact VARCHAR(150) NULL AFTER region;

CREATE INDEX idx_post_events_post_type ON post_events (post_id, event_type);
CREATE INDEX idx_offers_post_status ON offers (post_id, status);
ALTER TABLE offers
  ADD CONSTRAINT uq_offers_post_company UNIQUE (post_id, company_id);
