import { useEffect, useRef, useState } from 'react';

const VALID_TABS = new Set(['feed', 'performance', 'register', 'activity']);

export function parseRoute(hash, fallbackTab = 'feed') {
  const clean = (hash || '').replace(/^#/, '');
  const postMatch = clean.match(/^post\/(\d+)$/);
  if (postMatch) return { tab: VALID_TABS.has(fallbackTab) ? fallbackTab : 'feed', postId: Number(postMatch[1]) };
  if (VALID_TABS.has(clean)) return { tab: clean, postId: null };
  return { tab: 'feed', postId: null };
}

export function useHashRoute({ onLoginSuccess, onRouteChange }) {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [revision, setRevision] = useState(0);
  const fromTabRef = useRef(route.tab);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('login') === 'success') {
      onLoginSuccess?.();
      params.delete('login');
      const nextSearch = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (nextSearch ? '?' + nextSearch : '') + window.location.hash);
    }
  }, []);

  useEffect(() => {
    function handleHashChange() {
      const next = parseRoute(window.location.hash, fromTabRef.current);
      if (!next.postId) fromTabRef.current = next.tab;
      onRouteChange?.(next);
      setRoute(next);
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  function navigate(nextTab) {
    fromTabRef.current = nextTab;
    const targetHash = '#' + nextTab;
    const sameLogicalRoute = route.tab === nextTab && route.postId === null;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    if (sameLogicalRoute) {
      setRevision(r => r + 1);
    }
  }

  function openPostRoute(postId) {
    fromTabRef.current = route.tab;
    window.location.hash = '#post/' + postId;
  }

  function refresh() {
    setRevision(r => r + 1);
  }

  return { route, revision, fromTabRef, navigate, openPostRoute, refresh };
}
