async function renderCommunity(){
  nav();const c=el('content');c.replaceChildren();
  const panel=(title)=>{const p=node('div',undefined,'panel');p.append(node('h2',title));c.append(p);return p};
  const input=(p,label,multi=false)=>{const l=node('label',label);const f=node(multi?'textarea':'input');l.append(f);p.append(l);return f};
  const p=panel('커뮤니티 검색');
  const kind=node('select');for(const [v,t] of [['profile','사용자'],['job','채용'],['used','중고']]){const o=node('option',t);o.value=v;kind.append(o)}p.append(kind);
  const q=input(p,'검색어'),region=input(p,'지역');const results=node('div');
  p.append(button('검색',async()=>{const r=await call('search_community',{kind:kind.value,query:q.value,region:region.value});results.replaceChildren();for(const x of r.entries){const a=node('article');a.append(node('h3',x.title||x.alias),node('p',[x.alias,x.region,x.skills,x.bio,x.description,x.price!=null?x.price.toLocaleString()+'원':''].filter(Boolean).join(' · ')));results.append(a)}if(!r.entries.length)results.append(node('p','검색 결과가 없어요.'))}),results);
  const mine=await call('my_community');
  const pp=panel('내 공개 프로필 초안');
  const alias=input(pp,'공개 별명'),pr=input(pp,'지역'),skills=input(pp,'기술·관심사'),bio=input(pp,'소개',true);
  if(mine.profile){const d=mine.profile.draft;alias.value=d.alias;pr.value=d.region;skills.value=d.skills;bio.value=d.bio||''}
  pp.append(button('초안 저장',async()=>{await call('save_community_profile',{alias:alias.value,region:pr.value,skills:skills.value,bio:bio.value});notice('비공개 초안을 저장했어요.');await renderCommunity()}));
  if(mine.profile){pp.append(node('p',mine.profile.published?'현재 공개 중':'현재 비공개','eyebrow'),button('저장된 초안 공개',async()=>{if(confirm('저장된 프로필을 다른 사용자에게 공개할까요?\n'+JSON.stringify(mine.profile.draft,null,2))){await call('publish_community_profile',{confirm:'확인',draftHash:mine.profile.draftHash});await renderCommunity()}}),button('프로필 숨기기',async()=>{if(confirm('공개 프로필을 숨길까요?')){await call('hide_community_entry',{kind:'profile',confirm:'확인'});await renderCommunity()}},true))}
  const lp=panel('채용·중고 글 초안');const lk=node('select');for(const [v,t] of [['job','채용'],['used','중고']]){const o=node('option',t);o.value=v;lk.append(o)}lp.append(lk);
  const title=input(lp,'제목'),lr=input(lp,'지역'),la=input(lp,'공개 별명 또는 업체명'),desc=input(lp,'설명',true),price=input(lp,'중고 가격 원 (선택)');
  let editingId='';
  lp.append(button('비공개 초안 저장',async()=>{const a={kind:lk.value,title:title.value,region:lr.value,alias:la.value,description:desc.value};if(editingId)a.id=editingId;if(lk.value==='used'&&price.value!=='')a.price=Number(price.value);await call('save_community_listing',a);notice('초안을 저장했어요.');await renderCommunity()}));
  for(const x of mine.listings){const a=node('article');a.append(node('h3',x.draft.title),node('p',x.draft.description),node('p',x.published?'공개 중':'비공개 초안','eyebrow'));
    a.append(button('초안 수정',()=>{const d=x.draft;editingId=x.id;lk.value=d.kind;title.value=d.title;lr.value=d.region;la.value=d.alias;desc.value=d.description;price.value=d.price??'';lp.scrollIntoView({behavior:'smooth'})},true));
    a.append(button('초안 공개',async()=>{if(confirm('이 초안을 커뮤니티에 공개할까요?\n'+JSON.stringify(x.draft,null,2))){await call('publish_community_listing',{id:x.id,confirm:'확인',draftHash:x.draftHash});await renderCommunity()}}));
    if(x.published)a.append(button('공개 글 숨기기',async()=>{if(confirm('이 글을 검색에서 숨길까요?')){await call('hide_community_entry',{kind:'listing',id:x.id,confirm:'확인'});await renderCommunity()}},true));c.append(a)}
  const link=panel('외부 AI 연결 코드');link.append(node('p','외부 AI 연결 화면에만 입력하세요. 코드는 10분 동안 한 번 사용할 수 있어요.','eyebrow'));
  const code=node('p');link.append(button('연결 코드 만들기',async()=>{if(!confirm('외부 AI에 내 세콤 기록 접근을 연결할 코드를 만들까요?'))return;const r=await call('create_external_link_code');code.textContent=r.code+' · 10분 이내 사용';}),code);
}
