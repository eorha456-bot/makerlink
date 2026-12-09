import { useEffect, useRef, useState } from 'react';
import { request } from '../shared/api/makerlinkApi';

const PAGE_SIZE = 20;

function buildFeedPath({ category, keyword, offset }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
  if (category && category !== '전체') params.set('category', category);
  if (keyword.trim()) params.set('q', keyword.trim());
  return '/posts?' + params.toString();
}

export function useMarketplaceFeed({ enabled, revision, onError }) {
  const [category, setCategory] = useState('전체');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [feedState, setFeedState] = useState({ items: [], hasMore: false, loading: false });
  const hadErrorRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword), 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setFeedState(prev => ({ ...prev, loading: true }));
    request(buildFeedPath({ category, keyword: debouncedKeyword, offset: 0 }))
      .then(data => {
        if (!active) return;
        if (hadErrorRef.current) {
          hadErrorRef.current = false;
          onError?.('');
        }
        setFeedState({ items: data.items || [], hasMore: !!data.hasMore, loading: false });
      })
      .catch(e => {
        if (!active) return;
        hadErrorRef.current = true;
        setFeedState(prev => ({ ...prev, loading: false }));
        onError?.(e.message);
      });
    return () => { active = false; };
  }, [enabled, category, debouncedKeyword, revision]);

  async function loadMore() {
    if (feedState.loading || !feedState.hasMore) return;
    setFeedState(prev => ({ ...prev, loading: true }));
    try {
      const data = await request(buildFeedPath({ category, keyword: debouncedKeyword, offset: feedState.items.length }));
      if (hadErrorRef.current) {
        hadErrorRef.current = false;
        onError?.('');
      }
      setFeedState(prev => {
        const seen = new Set(prev.items.map(item => item.id));
        const nextItems = [...prev.items, ...(data.items || []).filter(item => !seen.has(item.id))];
        return { items: nextItems, hasMore: !!data.hasMore, loading: false };
      });
    } catch (e) {
      hadErrorRef.current = true;
      setFeedState(prev => ({ ...prev, loading: false }));
      onError?.(e.message);
    }
  }

  function resetFilter() {
    setCategory('전체');
    setKeyword('');
    setDebouncedKeyword('');
  }

  return {
    items: feedState.items,
    hasMore: feedState.hasMore,
    loading: feedState.loading,
    category,
    keyword,
    setCategory,
    setKeyword,
    loadMore,
    resetFilter
  };
}
