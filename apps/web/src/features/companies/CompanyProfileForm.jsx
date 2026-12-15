export function CompanyProfileForm({ company, onSave }) {
  return <form className="form-panel" onSubmit={e => { e.preventDefault(); onSave(Object.fromEntries(new FormData(e.currentTarget))); }}>
    <h2>기업 프로필</h2>
    <div className="form-row-2">
      <label>회사명<input name="name" required maxLength={150} defaultValue={company?.name || ''} /></label>
      <label>업종<input name="industry" required maxLength={100} defaultValue={company?.industry || ''} /></label>
    </div>
    <div className="form-row-2">
      <label>지역 (선택)<input name="region" maxLength={100} defaultValue={company?.region || ''} /></label>
      <label>담당자 연락처 (선택)
        <input name="contact" maxLength={150} placeholder="예: 031-000-0000 또는 purchase@company.kr" defaultValue={company?.contact || ''} />
        <small className="field-hint">매칭이 완료(채택)된 상대 기업에만 상호 공개됩니다.</small>
      </label>
    </div>
    <label>기업 소개 (선택)<textarea name="introduction" maxLength={1000} placeholder="주요 취급 품목, 보유 설비, 납품 가능 지역 등을 간단히 소개해 주세요." defaultValue={company?.introduction || ''} /></label>
    <button className="primary-action">기업 정보 저장</button>
  </form>;
}
