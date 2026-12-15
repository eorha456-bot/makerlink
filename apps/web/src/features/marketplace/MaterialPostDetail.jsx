import { MaterialPostSummary } from './MaterialPostSummary';
import { statusLabels } from './materialLabels';

export function MaterialPostDetail({ post, composing, company, signedIn, onBack, onContact, onSend, onProfile, onActivity, onClose }) {
  const open = ['OPEN', 'NEGOTIATING'].includes(post.status);
  const action = post.type === 'REQUEST' ? '공급 제안' : '공급 문의';
  const objParticle = post.type === 'REQUEST' ? '을' : '를';
  return <section className="page-content narrow-page">
    <button className="filter" onClick={onBack}>목록으로</button>
    <article className="marketplace-post post-detail">
      <MaterialPostSummary post={post} />
      {open && company?.id !== post.companyId && (
        post.myOfferStatus ? (
          <div className="offer-sent-notice" role="status">
            <p>이미 {action}{objParticle} 보낸 게시물입니다. <strong>({statusLabels[post.myOfferStatus] || post.myOfferStatus})</strong></p>
            <button type="button" className="filter" onClick={onActivity}>내 활동에서 확인</button>
          </div>
        ) : composing ? (
          <form onSubmit={e => { e.preventDefault(); onSend(new FormData(e.currentTarget).get('message')); }}>
            <label>{action} 내용<textarea name="message" required maxLength={2000} /></label>
            <button className="primary-action">{action} 보내기</button>
          </form>
        ) : company ? (
          <button className="primary-action" onClick={onContact}>{action}하기</button>
        ) : signedIn ? (
          <button onClick={onProfile}>기업 프로필 등록</button>
        ) : (
          <p>상단에서 로그인하면 {action}{objParticle} 보낼 수 있습니다.</p>
        )
      )}
      {open && company?.id === post.companyId && <button className="filter" onClick={onClose}>모집 마감</button>}
    </article>
  </section>;
}
