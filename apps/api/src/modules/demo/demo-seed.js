const DEMO_ACCOUNTS = {
  buyer: {
    kakaoId: 'demo_buyer_hanbit',
    nickname: '한빛정밀 담당자',
    companyName: '한빛정밀기계',
    industry: '정밀가공·기계부품',
    region: '경기 시흥시',
    contact: '031-492-1180 · purchase@hanbit-precision.kr',
    introduction: '산업용 자동화 설비 및 CNC 정밀 부품을 생산하는 중소 제조기업입니다.'
  },
  supplier: {
    kakaoId: 'demo_supplier_daesung',
    nickname: '대성패키징 영업팀',
    companyName: '대성패키징',
    industry: '산업용 포장재·소모품',
    region: '인천 남동구',
    contact: '032-814-7720 · sales@daesung-pack.kr',
    introduction: '강화 골판지 박스, 완충재, 방청 필름 등 제조 현장 맞춤 포장재를 당일 출고합니다.'
  },
  partner: {
    kakaoId: 'demo_partner_samjin',
    nickname: '삼진소재 관리팀',
    companyName: '삼진소재테크',
    industry: '알루미늄·특수강 원자재',
    region: '충남 천안시',
    contact: '041-553-2940 · biz@samjin-metal.kr',
    introduction: 'AL6061·SUS304 규격 절단품 및 소량 다품종 원자재 납품 전문 기업입니다.'
  }
};

function offsetDate(daysFromNow) {
  const date = new Date(Date.now() + daysFromNow * 86400000);
  return date.toISOString().slice(0, 10);
}

async function upsertAccount(pool, account) {
  await pool.execute(
    'INSERT INTO users (kakao_id, nickname) VALUES (?, ?) ON DUPLICATE KEY UPDATE nickname = VALUES(nickname)',
    [account.kakaoId, account.nickname]
  );
  const [[user]] = await pool.execute('SELECT id FROM users WHERE kakao_id = ?', [account.kakaoId]);
  const userId = user.id;
  await pool.execute(
    `INSERT INTO companies (user_id, company_name, business_type, region, contact, introduction)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE company_name = VALUES(company_name), business_type = VALUES(business_type),
       region = VALUES(region), contact = VALUES(contact), introduction = VALUES(introduction)`,
    [userId, account.companyName, account.industry, account.region, account.contact, account.introduction]
  );
  const [[company]] = await pool.execute('SELECT id FROM companies WHERE user_id = ?', [userId]);
  return { userId, companyId: company.id };
}

async function seedDemoData(pool) {
  const buyer = await upsertAccount(pool, DEMO_ACCOUNTS.buyer);
  const supplier = await upsertAccount(pool, DEMO_ACCOUNTS.supplier);
  const partner = await upsertAccount(pool, DEMO_ACCOUNTS.partner);

  const [existing] = await pool.execute(
    'SELECT COUNT(*) AS count FROM posts WHERE company_id IN (?, ?, ?)',
    [buyer.companyId, supplier.companyId, partner.companyId]
  );
  if (Number(existing[0]?.count || 0) > 0) {
    return { seeded: false, accounts: { buyer, supplier, partner } };
  }

  const seedPosts = [
    {
      owner: buyer, type: 'REQUEST', category: '포장재', status: 'MATCHED',
      title: '수출용 강화 골판지 박스 2중(DW) 급구',
      specification: '480 × 360 × 320 mm, DW-180, 파렛트 적재용',
      quantity: 1200, deadline: offsetDate(2), views: 34, clicks: 11
    },
    {
      owner: buyer, type: 'REQUEST', category: '부품', status: 'NEGOTIATING',
      title: 'SUS304 육각 소켓 볼트 정기 납품처 모집',
      specification: 'M8 × 30 mm, 전산, 와셔 포함 세트',
      quantity: 5000, deadline: offsetDate(3), views: 27, clicks: 8
    },
    {
      owner: buyer, type: 'REQUEST', category: '원자재', status: 'OPEN',
      title: '알루미늄 6061-T6 판재 레이저 절단품 요청',
      specification: '12T × 600 × 400 mm, 공차 ±0.2 mm',
      quantity: 80, deadline: offsetDate(1), views: 19, clicks: 5
    },
    {
      owner: supplier, type: 'SUPPLY', category: '포장재', status: 'OPEN',
      title: 'ESD 정전기 방지 에어캡 롤 즉시 출고 가능',
      specification: '폭 1,200 mm × 50 m, 핑크 정전기 방지 사양',
      quantity: 150, deadline: offsetDate(7), views: 22, clicks: 6
    },
    {
      owner: partner, type: 'SUPPLY', category: '원자재', status: 'OPEN',
      title: 'SUS304 환봉(Ø25) 잉여 재고 소량 분할 공급',
      specification: 'Ø25 × 2,000 mm, 밀시트(Mill Sheet) 제공 가능',
      quantity: 300, deadline: offsetDate(10), views: 16, clicks: 4
    },
    {
      owner: partner, type: 'REQUEST', category: '소모품', status: 'OPEN',
      title: '절삭유 필터 부직포 롤 월간 구매',
      specification: '폭 500 mm × 100 m, 25 마이크론, 월 40롤 소요',
      quantity: 40, deadline: offsetDate(5), views: 14, clicks: 3
    }
  ];

  const postIds = [];
  for (const item of seedPosts) {
    const [res] = await pool.execute(
      'INSERT INTO posts (company_id, post_type, category, title, specification, quantity, due_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [item.owner.companyId, item.type, item.category, item.title, item.specification, item.quantity, item.deadline, item.status]
    );
    const postId = res.insertId;
    postIds.push(postId);

    const eventPlaceholders = [];
    const eventParams = [];
    for (let i = 0; i < item.views; i += 1) {
      eventPlaceholders.push("(?, ?, 'VIEW')");
      eventParams.push(postId, i % 2 === 0 ? supplier.userId : partner.userId);
    }
    for (let i = 0; i < item.clicks; i += 1) {
      eventPlaceholders.push("(?, ?, 'CONTACT_CLICK')");
      eventParams.push(postId, i % 2 === 0 ? supplier.userId : partner.userId);
    }
    if (eventPlaceholders.length) {
      await pool.execute(
        `INSERT INTO post_events (post_id, user_id, event_type) VALUES ${eventPlaceholders.join(', ')}`,
        eventParams
      );
    }
  }

  // Matched offer on post 0 (buyer request <- supplier accepted)
  await pool.execute(
    "INSERT INTO offers (post_id, company_id, message, status) VALUES (?, ?, ?, 'ACCEPTED')",
    [postIds[0], supplier.companyId, '인천 남동공단 자체 생산 라인에서 2일 내 전량 납품 가능합니다. 개당 단가 1,450원(VAT 별도), 파렛트 래핑 출고 포함입니다.']
  );
  // Pending offer on post 1 (buyer request <- partner pending, so buyer can test 채택/거절 immediately)
  await pool.execute(
    "INSERT INTO offers (post_id, company_id, message, status) VALUES (?, ?, ?, 'PENDING')",
    [postIds[1], partner.companyId, 'SUS304 M8×30 세트 상시 재고 보유 중입니다. 5,000세트 기준 3영업일 납기 가능하며 성적서 첨부해 드립니다.']
  );

  return { seeded: true, accounts: { buyer, supplier, partner } };
}

async function ensureDemoAccount(pool, role) {
  if (!['buyer', 'supplier'].includes(role)) return null;
  const { accounts } = await seedDemoData(pool);
  return { id: accounts[role].userId, role, companyName: DEMO_ACCOUNTS[role].companyName };
}

if (require.main === module) {
  const path = require('node:path');
  require('dotenv').config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
  const { mysqlPool } = require('../../config/mysql.pool');
  const { bootstrapDatabase } = require('../../config/database-bootstrap');
  bootstrapDatabase(mysqlPool)
    .then(() => seedDemoData(mysqlPool))
    .then(({ seeded }) => {
      console.log(seeded ? 'Demo seed data inserted.' : 'Demo seed data already exists.');
    })
    .finally(() => mysqlPool.end());
}

module.exports = { DEMO_ACCOUNTS, seedDemoData, ensureDemoAccount };
