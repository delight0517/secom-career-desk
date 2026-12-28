function communityTools() {
  const confirm = str('사용자가 공개 또는 숨김을 명시적으로 승인한 경우에만 실행',{enum:['확인']});
  const publishTool=(name,description,properties,required)=>({
    ...tool(name,description,properties,required,false),
    annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}
  });
  return [
    tool('search_community','공개에 동의한 사용자 프로필과 채용·중고 글을 검색합니다.',{
      kind:str('검색 대상',{enum:['profile','job','used']}),query:str('검색어',{maxLength:160}),
      region:str('지역',{maxLength:80}),limit:integer('최대 개수',1,100)
    },['kind']),
    tool('my_community','내 프로필 초안과 게시물 초안 및 공개 상태를 봅니다.',{}),
    tool('save_community_profile','공개 프로필 초안을 저장합니다. 기존 공개 내용은 변경하지 않습니다.',{
      alias:str('공개 별명',{maxLength:40}),region:str('활동 지역',{maxLength:80}),
      skills:str('공개 기술·관심사',{maxLength:300}),bio:str('공개 소개',{maxLength:1000})
    },['alias','region','skills'],false),
    publishTool('publish_community_profile','사용자가 확인한 프로필 초안을 공개합니다. my_community의 draftHash를 사용하고 공개 전에 사용자 승인을 받으세요.',{confirm,draftHash:str('확인한 초안의 해시',{maxLength:64})},['confirm','draftHash']),
    tool('save_community_listing','채용 또는 중고 글의 비공개 초안을 저장합니다. id가 있으면 초안만 수정합니다.',{
      id:str('기존 글 ID',{maxLength:100}),kind:str('글 종류',{enum:['job','used']}),
      title:str('공개 제목',{maxLength:160}),region:str('지역',{maxLength:80}),
      alias:str('공개 작성자 또는 업체 별명',{maxLength:40}),description:str('공개 설명',{maxLength:4000}),
      price:integer('중고 희망 가격 원',0,100000000)
    },['kind','title','region','alias','description'],false),
    publishTool('publish_community_listing','사용자가 확인한 글 초안을 커뮤니티에 공개합니다. my_community의 draftHash를 사용하고 게시 전에 사용자 승인을 받으세요.',{id:str('글 ID',{maxLength:100}),confirm,draftHash:str('확인한 초안의 해시',{maxLength:64})},['id','confirm','draftHash']),
    publishTool('hide_community_entry','내 공개 프로필 또는 글을 검색에서 숨깁니다. 사용자 승인 후 실행하세요.',{
      kind:str('대상',{enum:['profile','listing']}),id:str('글 ID, 글을 숨길 때 필요',{maxLength:100}),confirm
    },['kind','confirm']),
    tool('recommend_community_jobs','내 목표 직무 또는 입력한 키워드에 맞는 공개 채용 글을 찾습니다.',{
      query:str('직무 키워드, 생략하면 내 목표 직무 사용',{maxLength:160}),region:str('지역',{maxLength:80})
    })
  ];
}
async function communityCall(db,owner,name,a) {
  const now=()=>new Date().toISOString();
  const id=()=>crypto.randomUUID();
  const clean=(v,label)=>{if(!v?.trim())throw Error(label+' 값이 필요합니다.');return v.trim()};
  const profile=()=>db.prepare('SELECT id,draft,public_data FROM community_profiles WHERE owner=?').bind(owner).first();
  const listing=(key)=>db.prepare('SELECT id,draft,public_data FROM community_listings WHERE owner=? AND id=?').bind(owner,key).first();
  const unpack=async r=>r?{id:r.id,draft:JSON.parse(r.draft),draftHash:await communityHash(r.draft),published:r.public_data?JSON.parse(r.public_data):null}:null;
  if(name==='my_community'){
    const rows=await db.prepare('SELECT id,draft,public_data FROM community_listings WHERE owner=? ORDER BY updated_at DESC LIMIT 100').bind(owner).all();
    return {profile:await unpack(await profile()),listings:await Promise.all(rows.results.map(unpack))};
  }
  if(name==='save_community_profile'){
    const data={alias:clean(a.alias,'별명'),region:clean(a.region,'지역'),skills:clean(a.skills,'기술'),bio:a.bio||''};
    const old=await profile(),key=old?.id||id();
    await db.prepare('INSERT INTO community_profiles(owner,id,draft,updated_at) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET draft=excluded.draft,updated_at=excluded.updated_at')
      .bind(owner,key,JSON.stringify(data),now()).run();
    return {id:key,draft:data,draftHash:await communityHash(JSON.stringify(data)),published:!!old?.public_data};
  }
  if(name==='save_community_listing'){
    const old=a.id?await listing(a.id):null;
    if(a.id&&!old)throw Error('내 글을 찾지 못했습니다.');
    if(a.kind==='job'&&a.price!==undefined)throw Error('가격은 중고 글에만 입력하세요.');
    const data={kind:a.kind,title:clean(a.title,'제목'),region:clean(a.region,'지역'),alias:clean(a.alias,'별명'),description:clean(a.description,'설명')};
    if(a.price!==undefined)data.price=a.price;
    const key=old?.id||id();
    if(old)await db.prepare('UPDATE community_listings SET draft=?,updated_at=? WHERE owner=? AND id=?').bind(JSON.stringify(data),now(),owner,key).run();
    else await db.prepare('INSERT INTO community_listings(owner,id,draft,updated_at) VALUES(?,?,?,?)').bind(owner,key,JSON.stringify(data),now()).run();
    return {id:key,draft:data,draftHash:await communityHash(JSON.stringify(data)),published:!!old?.public_data};
  }
  if(name==='publish_community_profile'||name==='publish_community_listing'||name==='hide_community_entry'){
    if(a.confirm!=='확인')throw Error('공개 또는 숨김에 대한 사용자 확인이 필요합니다.');
    if(name==='publish_community_profile'){
      const p=await profile();if(!p)throw Error('프로필 초안을 먼저 저장하세요.');
      if(a.draftHash!==await communityHash(p.draft))throw Error('초안이 변경되었습니다. 다시 확인하세요.');
      const r=await db.prepare('UPDATE community_profiles SET public_data=draft,updated_at=? WHERE owner=? AND draft=?').bind(now(),owner,p.draft).run();
      if(!r.meta.changes)throw Error('초안이 변경되었습니다. 다시 확인하세요.');return {id:p.id,published:true};
    }
    if(name==='publish_community_listing'){
      const p=await listing(a.id);if(!p)throw Error('내 글을 찾지 못했습니다.');
      if(a.draftHash!==await communityHash(p.draft))throw Error('초안이 변경되었습니다. 다시 확인하세요.');
      const r=await db.prepare('UPDATE community_listings SET public_data=draft,updated_at=? WHERE owner=? AND id=? AND draft=?').bind(now(),owner,a.id,p.draft).run();
      if(!r.meta.changes)throw Error('초안이 변경되었습니다. 다시 확인하세요.');return {id:a.id,published:true};
    }
    if(a.kind==='profile'){
      const p=await profile();if(!p)throw Error('프로필을 찾지 못했습니다.');
      await db.prepare('UPDATE community_profiles SET public_data=NULL,updated_at=? WHERE owner=?').bind(now(),owner).run();return {id:p.id,published:false};
    }
    if(!a.id||!await listing(a.id))throw Error('내 글을 찾지 못했습니다.');
    await db.prepare('UPDATE community_listings SET public_data=NULL,updated_at=? WHERE owner=? AND id=?').bind(now(),owner,a.id).run();return {id:a.id,published:false};
  }
  if(name==='search_community'||name==='recommend_community_jobs'){
    let kind=a.kind,query=a.query||'',region=a.region||'';
    if(name==='recommend_community_jobs'){
      kind='job';
      if(!query){const row=await db.prepare("SELECT data FROM records WHERE owner=? AND kind='settings' AND id='main'").bind(owner).first();query=row?JSON.parse(row.data).targetRole||'':''}
      if(!query)return {entries:[],note:'목표 직무 또는 검색어를 입력하세요.'};
    }
    const limit=a.limit||50;
    const rows=kind==='profile'
      ?await db.prepare("SELECT id,public_data FROM community_profiles WHERE public_data IS NOT NULL AND instr(lower(public_data),lower(?))>0 AND instr(lower(json_extract(public_data,'$.region')),lower(?))>0 ORDER BY updated_at DESC LIMIT ?").bind(query,region,limit).all()
      :await db.prepare("SELECT id,public_data FROM community_listings WHERE public_data IS NOT NULL AND json_extract(public_data,'$.kind')=? AND instr(lower(public_data),lower(?))>0 AND instr(lower(json_extract(public_data,'$.region')),lower(?))>0 ORDER BY updated_at DESC LIMIT ?").bind(kind,query,region,limit).all();
    return {entries:rows.results.map(r=>({id:r.id,...JSON.parse(r.public_data)}))};
  }
  throw Error('알 수 없는 도구입니다.');
}


async function communityHash(value){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
async function createExternalLinkCode(db,owner){
  const code=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const hash=await communityHash(code),expires=Date.now()+600000;
  await db.prepare('INSERT INTO community_link_codes(owner,code_hash,expires_at) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at')
    .bind(owner,hash,expires).run();
  return {code,expiresAt:new Date(expires).toISOString()};
}

function careerTools(){
  return [
    tool('career_action_plan','내 지원 마감과 근무를 기준으로 다가오는 일정과 할 일을 정리합니다.',{days:integer('앞으로 확인할 일수',1,60)}),
    tool('prepare_interview','내 지원 기록과 포트폴리오 제목을 바탕으로 면접 준비 질문을 정리합니다.',{applicationId:str('지원 기록 ID',{maxLength:100})},['applicationId']),
    tool('compare_applications','내 지원 기록 두 개의 직무, 마감, 상태, 메모를 비교합니다.',{firstId:str('첫 지원 기록 ID',{maxLength:100}),secondId:str('둘째 지원 기록 ID',{maxLength:100})},['firstId','secondId'])
  ];
}
async function careerCall(db,owner,name,a){
  const read=async(kind,id)=>{
    const row=await db.prepare('SELECT data FROM records WHERE owner=? AND kind=? AND id=?').bind(owner,kind,id).first();
    if(!row)throw Error('내 기록을 찾지 못했습니다.');
    return {...JSON.parse(row.data),id};
  };
  const list=async kind=>{
    const r=await db.prepare('SELECT id,data FROM records WHERE owner=? AND kind=? ORDER BY updated_at DESC LIMIT 1000').bind(owner,kind).all();
    return r.results.map(x=>({...JSON.parse(x.data),id:x.id}));
  };
  if(name==='compare_applications')return {applications:[await read('application',a.firstId),await read('application',a.secondId)]};
  if(name==='prepare_interview'){
    const application=await read('application',a.applicationId);
    const portfolio=await list('portfolio');
    return {application,portfolio:portfolio.map(x=>({id:x.id,title:x.title})),questions:[
      application.role+' 직무에 지원한 이유는 무엇인가요?',
      '관련 경험에서 맡은 역할과 결과를 어떻게 설명할 수 있나요?',
      '어려운 상황을 해결한 사례는 무엇인가요?',
      '회사에 확인하고 싶은 근무 조건은 무엇인가요?'
    ]};
  }
  const start=today(),end=new Date(Date.parse(start+'T00:00:00Z')+(a.days||14)*86400000).toISOString().slice(0,10);
  const apps=(await list('application')).filter(x=>x.deadline&&x.deadline>=start&&x.deadline<=end&&!['합격','불합격','포기'].includes(x.status));
  const shifts=(await list('shift')).filter(x=>x.date>=start&&x.date<=end&&x.state!=='취소');
  const tasks=[...apps.map(x=>({date:x.deadline,type:'지원 마감',id:x.id,title:x.company+' · '+x.role})),...shifts.map(x=>({date:x.date,type:'근무',id:x.id,title:x.company,start:x.start,end:x.end}))].sort((x,y)=>x.date.localeCompare(y.date));
  return {start,end,tasks,note:'최근 수정한 유형별 최대 1,000개 기록을 확인했습니다.'};
}
