const materialPostBaseQuery = `SELECT p.id, p.company_id AS companyId, c.company_name AS company,
  p.post_type AS type, p.title, p.category, p.specification, p.quantity,
  DATE_FORMAT(p.due_date,'%Y-%m-%d') AS deadline, p.status
  FROM posts p
  JOIN companies c ON c.id=p.company_id`;

async function attachPostMetrics(pool, posts) {
  if (!posts.length) return [];
  const ids = posts.map(post => post.id);
  const placeholders = ids.map(() => '?').join(',');
  const [[eventRows], [offerRows]] = await Promise.all([
    pool.execute(
      `SELECT post_id, SUM(event_type='VIEW') AS views, SUM(event_type='CONTACT_CLICK') AS clicks
       FROM post_events WHERE post_id IN (${placeholders}) GROUP BY post_id`,
      ids
    ),
    pool.execute(
      `SELECT post_id, COUNT(*) AS offers, SUM(status='ACCEPTED') AS matched
       FROM offers WHERE post_id IN (${placeholders}) GROUP BY post_id`,
      ids
    )
  ]);
  const eventMap = new Map(eventRows.map(row => [row.post_id, row]));
  const offerMap = new Map(offerRows.map(row => [row.post_id, row]));
  return posts.map(post => {
    const ev = eventMap.get(post.id);
    const of = offerMap.get(post.id);
    return {
      ...post,
      views: Number(ev?.views || 0),
      clicks: Number(ev?.clicks || 0),
      offers: Number(of?.offers || 0),
      matched: Number(of?.matched || 0)
    };
  });
}

module.exports = { materialPostBaseQuery, attachPostMetrics };
