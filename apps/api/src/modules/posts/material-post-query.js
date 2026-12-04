const materialPostQuery = `SELECT p.id, p.company_id AS companyId, c.company_name AS company,
  p.post_type AS type, p.title, p.category, p.specification, p.quantity,
  DATE_FORMAT(p.due_date,'%Y-%m-%d') AS deadline, p.status,
  CAST(COALESCE(ev.views, 0) AS UNSIGNED) AS views,
  CAST(COALESCE(ev.clicks, 0) AS UNSIGNED) AS clicks,
  CAST(COALESCE(of_agg.offers, 0) AS UNSIGNED) AS offers,
  CAST(COALESCE(of_agg.matched, 0) AS UNSIGNED) AS matched
  FROM posts p
  JOIN companies c ON c.id=p.company_id
  LEFT JOIN (
    SELECT post_id,
      SUM(event_type='VIEW') AS views,
      SUM(event_type='CONTACT_CLICK') AS clicks
    FROM post_events
    GROUP BY post_id
  ) ev ON ev.post_id=p.id
  LEFT JOIN (
    SELECT post_id,
      COUNT(*) AS offers,
      SUM(status='ACCEPTED') AS matched
    FROM offers
    GROUP BY post_id
  ) of_agg ON of_agg.post_id=p.id`;
module.exports = { materialPostQuery };
