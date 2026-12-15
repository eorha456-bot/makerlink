import { apiBase } from '../api/makerlinkApi';
import { navTabs } from './BottomNavigation';

export function AppHeader({ title, companyName, session, activeTab, kakaoEnabled = true, onNavigate, onLogout }) {
  return <header className="app-header">
    <div className="header-inner">
      <div className="header-row">
        <button type="button" className="wordmark" onClick={() => onNavigate?.('feed')} aria-label="MakerLink 홈으로 이동">
          <i aria-hidden="true" />MakerLink
        </button>
        <nav className="desktop-nav" aria-label="주요 메뉴">
          {navTabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              aria-current={tab.id === activeTab ? 'page' : undefined}
              onClick={() => onNavigate?.(tab.id)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={tab.path} /></svg>
              {tab.label}
            </button>
          ))}
        </nav>
        {session?.userId
          ? <div className="session-actions"><span title={companyName}>{companyName || '로그인됨'}</span><button type="button" onClick={onLogout}>로그아웃</button></div>
          : session && kakaoEnabled && <a className="kakao-login-link" href={apiBase + '/auth/kakao'}>카카오 로그인</a>}
      </div>
      <h1>{title}</h1>
    </div>
  </header>;
}
