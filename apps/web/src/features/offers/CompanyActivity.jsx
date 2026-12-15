import { statusLabels } from '../marketplace/materialLabels';
import { CompanyProfileForm } from '../companies/CompanyProfileForm';
import { MarketplacePostCard } from '../marketplace/MarketplacePostCard';
export function CompanyActivity({ company, items, posts, onOpen, onSave, onDecide }) {
  return <section className="page-content">
    <div className="activity-columns">
      {['받은 제안·문의', '보낸 제안·문의'].map((title, index) => {
        const group = items.filter(o => (o.ownerId === company.id) === (index === 0));
        return <section key={title}><h2>{title}</h2>{group.length === 0 && <p>아직 내역이 없습니다.</p>}
          {group.map(o => <article key={o.id} className="marketplace-post">
            <span className={'post-badge status-' + String(o.status || 'PENDING').toLowerCase()}>{statusLabels[o.status]}</span>
            <h3>{o.title}</h3><small>{index === 0 ? o.sender : o.recipient}</small><p className="offer-message">{o.message}</p>
            {o.status === 'ACCEPTED' && (
              <div className="matched-contact" role="status">
                <small>매칭 상대 기업 연락처</small>
                <strong>{o.counterpartyContact || '상대 기업이 연락처를 아직 등록하지 않았습니다.'}</strong>
              </div>
            )}
            {index === 0 && o.status === 'PENDING' && <footer className="offer-actions">
              <button type="button" onClick={() => onDecide(o.id, 'REJECTED')}>거절</button>
              <button type="button" className="primary-action" onClick={() => onDecide(o.id, 'ACCEPTED')}>채택</button>
            </footer>}
          </article>)}</section>;
      })}
    </div>
    <h2>내 게시물</h2>{!posts.length && <p>등록한 게시물이 없습니다.</p>}
    {!!posts.length && <div className="post-list">{posts.map(p => <MarketplacePostCard key={p.id} post={p} onOpen={onOpen} />)}</div>}
    <details><summary>기업 프로필 수정</summary><CompanyProfileForm key={company?.id} company={company} onSave={onSave} /></details>
  </section>;
}
