const fs = require('node:fs/promises');
const path = require('node:path');

async function hasColumn(pool, tableName, columnName) {
  const [rows] = await pool.execute(
    'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1',
    [tableName, columnName]
  );
  return rows.length > 0;
}

async function hasIndex(pool, tableName, indexName) {
  const [rows] = await pool.execute(
    'SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1',
    [tableName, indexName]
  );
  return rows.length > 0;
}

async function ensureSchemaUpToDate(pool) {
  if (!(await hasColumn(pool, 'companies', 'contact'))) {
    await pool.query('ALTER TABLE companies ADD COLUMN contact VARCHAR(150) NULL AFTER region');
  }
  if (!(await hasIndex(pool, 'post_events', 'idx_post_events_post_type'))) {
    await pool.query('CREATE INDEX idx_post_events_post_type ON post_events (post_id, event_type)');
  }
  if (!(await hasIndex(pool, 'offers', 'idx_offers_post_status'))) {
    await pool.query('CREATE INDEX idx_offers_post_status ON offers (post_id, status)');
  }
  if (!(await hasIndex(pool, 'offers', 'uq_offers_post_company'))) {
    const [dups] = await pool.query(
      'SELECT 1 FROM offers GROUP BY post_id, company_id HAVING COUNT(*) > 1 LIMIT 1'
    );
    if (dups.length === 0) {
      await pool.query('ALTER TABLE offers ADD CONSTRAINT uq_offers_post_company UNIQUE (post_id, company_id)');
    } else {
      console.warn('Skipped uq_offers_post_company: legacy duplicate offers exist in database.');
    }
  }
}

async function bootstrapDatabase(pool) {
  const schemaPath = path.resolve(__dirname, '../../../../docs/database/001-create-makerlink-schema.sql');
  const schema = await fs.readFile(schemaPath, 'utf8');
  const tables = schema.split(';').map(sql => sql.trim()).filter(sql => /^CREATE TABLE /i.test(sql));
  if (!tables.length) throw new Error('No table definitions in the bootstrap schema');
  for (const table of tables) {
    await pool.query(table.replace(/^CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS '));
  }
  await ensureSchemaUpToDate(pool);
}

module.exports = { bootstrapDatabase, ensureSchemaUpToDate };
