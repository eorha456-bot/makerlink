import { categories } from './materialLabels';
import { MarketplacePostCard } from './MarketplacePostCard';

export function MarketplaceFeed({ posts, category, keyword, hasMore, loadingFeed, onCategoryChange, onKeywordChange, onResetFilter, onRegister, onLoadMore, onOpen }) {
  const hasFilter = category !== '전체' || keyword.trim() !== '';
  return <section className="page-content">
    <div className="feed-toolbar">
      <input type="search" aria-label="품목·규격·기업 검색" placeholder="품목·규격·기업 검색" value={keyword} onChange={e => onKeywordChange(e.target.value)} />
      <div className="filter-row">{['전체', ...categories].map(c => (
        <button key={c} type="button" aria-pressed={c === category} className={'filter ' + (c === category ? 'active' : '')} onClick={() => onCategoryChange(c)}>{c}</button>
      ))}</div>
    </div>
    {loadingFeed && !posts.length && <p role="status">게시물을 불러오는 중…</p>}
    <div className="post-list">{posts.map(post => <MarketplacePostCard key={post.id} post={post} onOpen={onOpen} />)}</div>
    {!loadingFeed && !posts.length && (
      <div className="empty-state">
        <p>{hasFilter ? '조건에 맞는 게시물이 없습니다.' : '첫 자재 요청이나 공급 품목을 등록해 주세요.'}</p>
        {hasFilter
          ? <button type="button" className="filter" onClick={onResetFilter}>필터 초기화</button>
          : <button type="button" className="primary-action" onClick={onRegister}>게시물 등록하기</button>}
      </div>
    )}
    {hasMore && <button type="button" className="filter load-more-button" disabled={loadingFeed} onClick={onLoadMore}>{loadingFeed ? '불러오는 중…' : '더 보기'}</button>}
  </section>;
}
