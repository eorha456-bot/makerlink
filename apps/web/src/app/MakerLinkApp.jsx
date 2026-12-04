import { useEffect, useRef, useState } from 'react';
import { request } from '../shared/api/makerlinkApi';
import { AppHeader } from '../shared/components/AppHeader';
import { BottomNavigation } from '../shared/components/BottomNavigation';
import { MarketplaceFeed } from '../features/marketplace/MarketplaceFeed';
import { MaterialPostForm } from '../features/marketplace/MaterialPostForm';
import { MaterialPostDetail } from '../features/marketplace/MaterialPostDetail';
import { CompanyProfileForm } from '../features/companies/CompanyProfileForm';
import { CompanyActivity } from '../features/offers/CompanyActivity';
import { PerformanceDashboard } from '../features/analytics/PerformanceDashboard';
import './marketplace-layout.css';

const pageTitles = { feed: '자재 매칭 피드', register: '자재 게시물 등록', activity: '내 활동', performance: '우리 기업 홍보 성과' };
const VALID_TABS = new Set(Object.keys(pageTitles));
const PAGE_SIZE = 20;

function parseRoute(hash, fallbackTab = 'feed') {
  const clean = (hash || '').replace(/^#/, '');
  const postMatch = clean.match(/^post\/(\d+)$/);
  if (postMatch) return { tab: VALID_TABS.has(fallbackTab) ? fallbackTab : 'feed', postId: Number(postMatch[1]) };
  if (VALID_TABS.has(clean)) return { tab: clean, postId: null };
  return { tab: 'feed', postId: null };
}

function buildFeedPath({ category, keyword, offset }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
  if (category && category !== '전체') params.set('category', category);
  if (keyword.trim()) params.set('q', keyword.trim());
  return '/posts?' + params.toString();
}

async function loadScreen(route) {
  const session = await request('/auth/session').catch(error => {
    if (error.status === 401) return { userId: null };
    throw error;
  });
  const company = session.userId ? await request('/companies/me') : null;
  if (route.postId) {
    const detailPost = await request('/posts/' + route.postId);
    return { session, company, myPosts: [], offers: [], dashboard: null, detailPost };
  }
  const [myPostsRes, activityRes, dashboard] = await Promise.all([
    company && route.tab === 'activity' ? request('/posts/mine') : null,
    company && route.tab === 'activity' ? request('/offers/mine') : null,
    company && route.tab === 'performance' ? request('/analytics/dashboard') : null
  ]);
  return {
    session,
    company,
    myPosts: myPostsRes?.items || [],
    offers: activityRes?.items || [],
    dashboard,
    detailPost: null
  };
}

export function MakerLinkApp() {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [screen, setScreen] = useState(null);
  const [revision, setRevision] = useState(0);
  const [category, setCategory] = useState('전체');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [feedState, setFeedState] = useState({ items: [], hasMore: false, loading: false });
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const fromTabRef = useRef(route.tab);
  const viewedPostIdRef = useRef(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('login') === 'success') {
      setNotice('카카오 로그인이 완료되었습니다.');
      params.delete('login');
      const nextSearch = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (nextSearch ? '?' + nextSearch : '') + window.location.hash);
    }
  }, []);

  useEffect(() => {
    function onHashChange() {
      const next = parseRoute(window.location.hash, fromTabRef.current);
      if (!next.postId) {
        fromTabRef.current = next.tab;
        viewedPostIdRef.current = null;
      }
      setComposing(false);
      setError('');
      setRoute(next);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword), 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    let active = true;
    setScreen(null);
    loadScreen(route).then(value => {
      if (!active) return;
      setScreen(value);
      if (route.postId && value.detailPost && viewedPostIdRef.current !== route.postId) {
        viewedPostIdRef.current = route.postId;
        request('/posts/' + route.postId + '/events', 'POST', { eventType: 'VIEW' }).catch(() => {});
      }
    }).catch(e => {
      if (active) setError(e.message);
    });
    return () => { active = false; };
  }, [route.tab, route.postId, revision]);

  useEffect(() => {
    if (route.postId || route.tab !== 'feed') return;
    let active = true;
    setFeedState(prev => ({ ...prev, loading: true }));
    request(buildFeedPath({ category, keyword: debouncedKeyword, offset: 0 })).then(data => {
      if (!active) return;
      setFeedState({ items: data.items || [], hasMore: !!data.hasMore, loading: false });
    }).catch(e => {
      if (!active) return;
      setFeedState(prev => ({ ...prev, loading: false }));
      setError(e.message);
    });
    return () => { active = false; };
  }, [route.tab, route.postId, category, debouncedKeyword, revision]);

  function navigate(nextTab, message = '') {
    fromTabRef.current = nextTab;
    viewedPostIdRef.current = null;
    setComposing(false);
    setError('');
    setNotice(message);
    const targetHash = '#' + nextTab;
    const sameLogicalRoute = route.tab === nextTab && route.postId === null;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    if (sameLogicalRoute) {
      setRevision(r => r + 1);
    }
  }

  async function perform(operation) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try { await operation(); }
    catch (e) { setError(e.message); }
    finally { pending.current = false; setBusy(false); }
  }

  function openPost(post) {
    perform(async () => {
      fromTabRef.current = route.tab;
      await request('/posts/' + post.id + '/events', 'POST', { eventType: 'VIEW' });
      viewedPostIdRef.current = post.id;
      setComposing(false);
      window.location.hash = '#post/' + post.id;
    });
  }

  async function loadMorePosts() {
    if (feedState.loading || !feedState.hasMore) return;
    setFeedState(prev => ({ ...prev, loading: true }));
    try {
      const data = await request(buildFeedPath({ category, keyword: debouncedKeyword, offset: feedState.items.length }));
      setFeedState(prev => {
        const seen = new Set(prev.items.map(item => item.id));
        const nextItems = [...prev.items, ...(data.items || []).filter(item => !seen.has(item.id))];
        return { items: nextItems, hasMore: !!data.hasMore, loading: false };
      });
    } catch (e) {
      setFeedState(prev => ({ ...prev, loading: false }));
      setError(e.message);
    }
  }

  function saveCompany(values) {
    perform(async () => { await request('/companies/me', 'PUT', values); navigate(route.tab, '기업 정보를 저장했습니다.'); });
  }

  const detail = screen?.detailPost || null;

  function renderPage() {
    if (!screen) {
      if (error) {
        return <div className="page-content error-actions">
          <button type="button" className="filter" onClick={() => setRevision(r => r + 1)}>다시 불러오기</button>
          {route.postId && <button type="button" className="filter" onClick={() => navigate('feed')}>홈으로 이동</button>}
        </div>;
      }
      return <p role="status">불러오는 중…</p>;
    }
    const { session, company, myPosts, offers, dashboard } = screen;
    if (detail) {
      return <MaterialPostDetail
        post={detail}
        company={company}
        signedIn={!!session.userId}
        composing={composing}
        onBack={() => navigate(fromTabRef.current || 'feed')}
        onProfile={() => navigate('activity')}
        onActivity={() => navigate('activity')}
        onClose={() => {
          if (window.confirm('모집을 마감할까요? 검토 대기 중인 제안은 미채택 처리됩니다.')) {
            perform(async () => { await request('/posts/' + detail.id + '/close', 'PATCH'); navigate('activity', '모집을 마감했습니다.'); });
          }
        }}
        onContact={() => perform(async () => { await request('/posts/' + detail.id + '/events', 'POST', { eventType: 'CONTACT_CLICK' }); setComposing(true); })}
        onSend={message => perform(async () => { await request('/offers', 'POST', { postId: detail.id, message }); navigate('activity', '상대 기업에 전달했습니다.'); })}
      />;
    }
    if (route.tab === 'feed') {
      return <MarketplaceFeed
        posts={feedState.items}
        category={category}
        keyword={keyword}
        hasMore={feedState.hasMore}
        loadingFeed={feedState.loading}
        onCategoryChange={setCategory}
        onKeywordChange={setKeyword}
        onResetFilter={() => { setCategory('전체'); setKeyword(''); setDebouncedKeyword(''); }}
        onRegister={() => navigate('register')}
        onLoadMore={loadMorePosts}
        onOpen={openPost}
      />;
    }
    if (!session.userId) return <section className="page-content"><p>상단의 카카오 로그인으로 계속해 주세요.</p></section>;
    if (!company) return <section className="page-content"><p>첫 이용 시 소속 기업을 등록해 주세요.</p><CompanyProfileForm onSave={saveCompany} /></section>;
    if (route.tab === 'register') return <MaterialPostForm onSave={values => perform(async () => { await request('/posts', 'POST', values); navigate('feed', '게시물이 등록되었습니다.'); })} />;
    if (route.tab === 'performance') return <PerformanceDashboard totals={dashboard.totals} posts={dashboard.items} />;
    return <CompanyActivity
      company={company}
      items={offers}
      posts={myPosts}
      onOpen={openPost}
      onSave={saveCompany}
      onDecide={(id, status) => perform(async () => {
        await request('/offers/' + id + '/status', 'PATCH', { status });
        navigate('activity', status === 'ACCEPTED' ? '매칭이 완료되었습니다.' : '제안을 거절했습니다.');
      })}
    />;
  }

  return <main className="app-shell"><fieldset className="screen-controls" disabled={busy}>
    <AppHeader
      title={detail ? (detail.type === 'REQUEST' ? '자재 요청 상세' : '공급 품목 상세') : pageTitles[route.tab]}
      companyName={screen?.company?.name}
      session={screen?.session}
      onLogout={() => perform(async () => { await request('/auth/logout', 'POST'); navigate('feed', '로그아웃했습니다.'); })}
    />
    {error && <p className="feedback error" role="alert">{error}</p>}
    {notice && <p className="feedback" role="status">{notice}</p>}
    {renderPage()}<BottomNavigation activeTab={route.tab} onChange={navigate} />
  </fieldset></main>;
}
