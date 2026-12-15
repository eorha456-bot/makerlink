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
import { useHashRoute } from './useHashRoute';
import { useMarketplaceFeed } from './useMarketplaceFeed';
import './marketplace-layout.css';

const pageTitles = { feed: '자재 매칭 피드', register: '자재 게시물 등록', activity: '내 활동', performance: '우리 기업 홍보 성과' };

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
  const [screen, setScreen] = useState(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [kakaoEnabled, setKakaoEnabled] = useState(true);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const viewedPostIdRef = useRef(null);
  const keepNoticeRef = useRef(false);

  const { route, revision, fromTabRef, navigate: moveRoute, openPostRoute, refresh } = useHashRoute({
    onLoginSuccess: () => setNotice('카카오 로그인이 완료되었습니다.'),
    onRouteChange: next => {
      if (!next.postId) viewedPostIdRef.current = null;
      setComposing(false);
      setError('');
      if (keepNoticeRef.current) keepNoticeRef.current = false;
      else setNotice('');
    }
  });

  const feed = useMarketplaceFeed({
    enabled: !route.postId && route.tab === 'feed',
    revision,
    onError: setError
  });

  useEffect(() => {
    request('/auth/config')
      .then(cfg => {
        setDemoEnabled(!!cfg?.demoLoginEnabled);
        if (typeof cfg?.kakaoLoginEnabled === 'boolean') setKakaoEnabled(cfg.kakaoLoginEnabled);
      })
      .catch(() => {});
  }, []);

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

  function navigate(nextTab, message = '') {
    viewedPostIdRef.current = null;
    setComposing(false);
    setError('');
    setNotice(message);
    keepNoticeRef.current = Boolean(message) && window.location.hash !== '#' + nextTab;
    moveRoute(nextTab);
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
      await request('/posts/' + post.id + '/events', 'POST', { eventType: 'VIEW' });
      viewedPostIdRef.current = post.id;
      setComposing(false);
      openPostRoute(post.id);
    });
  }

  function saveCompany(values) {
    perform(async () => { await request('/companies/me', 'PUT', values); navigate(route.tab, '기업 정보를 저장했습니다.'); });
  }

  function demoLogin(role) {
    perform(async () => {
      const res = await request('/auth/demo', 'POST', { role });
      navigate(route.tab, `${res.companyName} 체험 계정으로 로그인했습니다.`);
    });
  }

  const detail = screen?.detailPost || null;
  const isDemoBuyer = screen?.company?.name === '한빛정밀기계';
  const isDemoSupplier = screen?.company?.name === '대성패키징';

  function renderPage() {
    if (!screen) {
      if (error) {
        return <div className="page-content error-actions">
          <button type="button" className="filter" onClick={() => { setError(''); refresh(); }}>다시 불러오기</button>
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
        posts={feed.items}
        category={feed.category}
        keyword={feed.keyword}
        hasMore={feed.hasMore}
        loadingFeed={feed.loading}
        onCategoryChange={feed.setCategory}
        onKeywordChange={feed.setKeyword}
        onResetFilter={feed.resetFilter}
        onRegister={() => navigate('register')}
        onLoadMore={feed.loadMore}
        onOpen={openPost}
      />;
    }
    if (!session.userId) {
      return <section className="page-content">
        <div className="empty-state">
          <p>
            {kakaoEnabled
              ? `상단의 카카오 로그인${demoEnabled ? ' 또는 아래 체험 계정' : ''}으로 계속해 주세요.`
              : '아래 체험 계정으로 로그인해 계속해 주세요.'}
          </p>
          {demoEnabled && (
            <div className="demo-actions">
              <button type="button" className="primary-action" onClick={() => demoLogin('buyer')}>구매기업 체험 (한빛정밀)</button>
              <button type="button" className="filter" onClick={() => demoLogin('supplier')}>공급기업 체험 (대성패키징)</button>
            </div>
          )}
        </div>
      </section>;
    }
    if (!company) return <section className="page-content narrow-page"><p>첫 이용 시 소속 기업을 등록해 주세요.</p><CompanyProfileForm key={session.userId || 'new'} onSave={saveCompany} /></section>;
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
        navigate('activity', status === 'ACCEPTED' ? '매칭이 완료되었습니다. 상대 기업 연락처가 공개되었습니다.' : '제안을 거절했습니다.');
      })}
    />;
  }

  return <main className="app-shell"><fieldset className="screen-controls" disabled={busy}>
    <AppHeader
      title={detail ? (detail.type === 'REQUEST' ? '자재 요청 상세' : '공급 품목 상세') : pageTitles[route.tab]}
      companyName={screen?.company?.name}
      session={screen?.session}
      activeTab={route.tab}
      kakaoEnabled={kakaoEnabled}
      onNavigate={navigate}
      onLogout={() => perform(async () => { await request('/auth/logout', 'POST'); navigate('feed', '로그아웃했습니다.'); })}
    />
    {demoEnabled && (
      <div className="demo-bar" role="region" aria-label="포트폴리오 체험 계정 전환">
        <div className="demo-bar-inner">
          <span>{screen?.session?.userId ? '체험 계정 전환' : '카카오 없이 체험'}</span>
          <div className="demo-actions">
            <button type="button" className={'filter' + (isDemoBuyer ? ' active' : '')} aria-pressed={isDemoBuyer} onClick={() => demoLogin('buyer')}>구매기업(한빛정밀)</button>
            <button type="button" className={'filter' + (isDemoSupplier ? ' active' : '')} aria-pressed={isDemoSupplier} onClick={() => demoLogin('supplier')}>공급기업(대성패키징)</button>
          </div>
        </div>
      </div>
    )}
    {error && <p className="feedback error" role="alert">{error}</p>}
    {notice && <p className="feedback" role="status">{notice}</p>}
    {renderPage()}<BottomNavigation activeTab={route.tab} onChange={navigate} />
  </fieldset></main>;
}
