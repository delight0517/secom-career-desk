const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const integer = (description, minimum, maximum) => ({ type: 'integer', description, minimum, maximum });
const date = str('날짜 YYYY-MM-DD', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const time = str('시각 HH:MM', { pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' });
const tool = (name, description, properties, required = [], readOnly = true) => ({
  name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false }
});
const fields = {
  company: str('회사 또는 가게', { maxLength: 120 }), role: str('직무', { maxLength: 160 }),
  status: str('지원 상태', { enum: ['관심','지원 준비','지원 완료','면접','합격','불합격','포기'] }),
  deadline: str('마감일 YYYY-MM-DD, 비우려면 빈 문자열', {pattern:'^$|^\\d{4}-\\d{2}-\\d{2}$'}), url: str('공고 링크', { maxLength: 2000 }), notes: str('메모', { maxLength: 6000 })
};
const TOOLS = [
  tool('search_records','지원, 근무, 포트폴리오, 설정을 검색합니다.',{ query: str('검색어'), kind: str('분류', { enum: ['application','shift','portfolio','settings'] }), limit: integer('최대 개수',1,100) }),
  tool('save_application','지원 기록을 추가하거나 수정합니다. 수정할 때 id를 사용하세요.',{ id: str('기존 기록 ID'), ...fields }, [], false),
  tool('save_shift','근무 기록을 추가하거나 수정합니다. 시급과 무급 휴게시간을 포함할 수 있습니다.',{
    id: str('기존 기록 ID'), company: str('가게 이름',{maxLength:120}), date, start: time, end: time,
    breakMinutes: integer('무급 휴게 분',0,720), hourlyWage: integer('시급 원',0,1000000),
    state: str('근무 상태',{enum:['예정','근무함','취소']}), notes: str('메모',{maxLength:1000})
  }, [], false),
  tool('estimate_pay','월별 세전 기본급을 계산합니다. 주휴·야간·연장 수당과 세금은 제외합니다.',{month: str('YYYY-MM',{pattern:'^\\d{4}-(0[1-9]|1[0-2])$'})},['month']),
  tool('save_portfolio','포트폴리오 메모를 추가하거나 수정합니다.',{
    id: str('기존 기록 ID'), title: str('제목',{maxLength:160}), content: str('내용',{maxLength:12000}), url: str('작품 링크',{maxLength:2000})
  }, [], false),
  tool('get_settings','저장된 사용자 설정을 봅니다.',{}),
  tool('save_settings','목표 직무, 일할 수 있는 시간 등 사용자 설정을 바꿉니다.',{
    targetRole: str('목표 직무',{maxLength:160}), availability: str('일할 수 있는 시간',{maxLength:1000}),
    weeklyGoal: str('주간 목표',{maxLength:1000})
  }, [], false),
  ...communityTools(),
  ...careerTools(),
  tool('job_search_links','채용 사이트 검색 링크를 만듭니다. 실시간 공고를 조회하지 않습니다.',{
    query: str('직무 또는 키워드',{maxLength:100}), region: str('지역',{maxLength:60})
  }, ['query'])
];
const json = (body, status = 200) => Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
const rpc = (id, result) => ({jsonrpc:'2.0',id,result});
const rpcError = (id, code, message) => ({jsonrpc:'2.0',id:id ?? null,error:{code,message}});
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
}
function validate(name, args) {
  const def = TOOLS.find(t=>t.name===name);
  if (!def) throw Error('알 수 없는 도구입니다.');
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('입력 형식을 확인해 주세요.');
  for (const k of def.inputSchema.required) if (args[k] === undefined || args[k] === '') throw Error(k+' 값이 필요합니다.');
  for (const [k,v] of Object.entries(args)) {
    const p=def.inputSchema.properties[k];
    if (!p || (p.type==='integer' ? !Number.isInteger(v) : typeof v!=='string')) throw Error(k+' 형식이 올바르지 않습니다.');
    if (p.enum && !p.enum.includes(v)) throw Error(k+' 값을 확인해 주세요.');
    if (p.pattern && !(new RegExp(p.pattern)).test(v)) throw Error(k+' 형식을 확인해 주세요.');
    if (p.maxLength && v.length>p.maxLength || p.minimum!==undefined && v<p.minimum || p.maximum!==undefined && v>p.maximum) throw Error(k+' 범위를 확인해 주세요.');
    if ((k==='date' || (k==='deadline' && v)) && !validDate(v)) throw Error(k+' 날짜를 확인해 주세요.');
    if (k==='url' && v) { let u; try {u=new URL(v);} catch {throw Error('링크 형식을 확인해 주세요.');} if (!['http:','https:'].includes(u.protocol)) throw Error('HTTP(S) 링크만 저장할 수 있습니다.'); }
  }
}
const minutes = s => Number(s.slice(0,2))*60+Number(s.slice(3,5));
function paidMinutes(s) { return Math.max(0,(minutes(s.end)-minutes(s.start)+1440)%1440-(s.breakMinutes||0)); }
function createBackend(db, owner) {
  if (!db || !owner) throw Error('저장소 또는 인증 정보가 없습니다.');
  const read = async (kind,id) => {
    const row=await db.prepare('SELECT data FROM records WHERE owner=? AND kind=? AND id=?').bind(owner,kind,id).first();
    return row ? JSON.parse(row.data) : null;
  };
  const list = async (kind, query='', limit=100) => {
    const rows=await db.prepare('SELECT id,data,updated_at FROM records WHERE owner=? AND kind=? AND instr(lower(data),lower(?))>0 ORDER BY updated_at DESC LIMIT ?')
      .bind(owner,kind,query,limit).all();
    return (rows.results||[]).map(r=>({...JSON.parse(r.data),id:r.id,updatedAt:r.updated_at}));
  };
  const save = async (kind,args,required, fixedId) => {
    const id=fixedId || args.id || crypto.randomUUID();
    const old=await read(kind,id);
    if (args.id && !old) throw Error('수정할 기록을 찾지 못했습니다.');
    const {id:ignored,...changes}=args;
    const data={...(old||{}),...changes};
    for (const k of required) if (!String(data[k]??'').trim()) throw Error(k+' 값이 필요합니다.');
    if (kind==='shift') {
      if (data.start===data.end) throw Error('시작과 종료 시각이 같습니다.');
      const duration=(minutes(data.end)-minutes(data.start)+1440)%1440;
      if ((data.breakMinutes||0)>duration) throw Error('휴게시간이 근무시간보다 깁니다.');
      data.state ||= data.date<today() ? '근무함' : '예정';
    }
    const at=new Date().toISOString();
    await db.prepare('INSERT INTO records(owner,kind,id,data,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at')
      .bind(owner,kind,id,JSON.stringify(data),at).run();
    return {record:{...data,id,updatedAt:at}};
  };
  return async (name,args={}) => {
    validate(name,args);
    switch(name) {
      case 'search_records': {
        const kinds=args.kind?[args.kind]:['application','shift','portfolio','settings'];
        const records={}; for(const k of kinds) records[k]=await list(k,args.query||'',args.limit||50);
        return {records};
      }
      case 'save_application': return save('application',args,['company','role']);
      case 'save_shift': return save('shift',args,['company','date','start','end']);
      case 'save_portfolio': return save('portfolio',args,['title']);
      case 'get_settings': return {settings:await read('settings','main') || {}};
      case 'save_settings': return save('settings',args,[],'main');
      case 'estimate_pay': {
        const rows=await list('shift',args.month,1000);
        const shifts=rows.filter(s=>s.date.startsWith(args.month)&&s.state!=='취소');
        const sum=state=>Math.round(shifts.filter(s=>!state||s.state===state).reduce((n,s)=>n+paidMinutes(s)*(s.hourlyWage||0)/60,0));
        return {month:args.month,worked:sum('근무함'),planned:sum('예정'),total:sum(),
          missingWage:shifts.filter(s=>s.hourlyWage==null).map(s=>s.id),note:'세전 기본급이며 주휴·야간·연장 수당 및 세금은 제외했습니다.'};
      }
      case 'job_search_links': {
        const q=encodeURIComponent([args.query,args.region].filter(Boolean).join(' '));
        return {links:[{name:'알바몬 검색',url:'https://www.albamon.com/search?stext='+q},
          {name:'사람인 검색',url:'https://www.saramin.co.kr/zf_user/search?searchword='+q},
          {name:'워크넷 검색',url:'https://www.work24.go.kr/' }],note:'검색 링크이며 공고의 현재 상태는 각 사이트에서 확인하세요.'};
      }
      default: return ['career_action_plan','prepare_interview','compare_applications'].includes(name) ? careerCall(db,owner,name,args) : communityCall(db,owner,name,args);
    }
  };
}
async function handleRpc(message, backend) {
  if (!message || message.jsonrpc!=='2.0' || typeof message.method!=='string') return rpcError(message?.id,-32600,'Invalid Request');
  if (!('id' in message)) return null;
  const {id,method,params={}}=message;
  if (method==='server/discover') return rpc(id,{supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  if (method==='initialize') return rpc(id,{protocolVersion:['2025-06-18','2025-03-26','2024-11-05'].includes(params.protocolVersion)?params.protocolVersion:'2025-06-18',
    capabilities:{tools:{listChanged:false}},serverInfo:{name:'secom-career-desk',version:'0.1.0'}});
  if (method==='ping') return rpc(id,{});
  if (method==='tools/list') return rpc(id,{tools:TOOLS});
  if (method==='tools/call') {
    try {
      const result=await backend(params.name,params.arguments||{});
      return rpc(id,{content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result});
    } catch(error) {
      return rpc(id,{isError:true,content:[{type:'text',text:error.message||'요청 실패'}]});
    }
  }
  return rpcError(id,-32601,'Method not found');
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    // Sites supplies these headers after authenticating the caller.
    const owner=request.headers.get('oai-authenticated-user-id');
    if (!owner) return json({error:'로그인이 필요합니다.'},401);
    if (url.pathname==='/' && request.method==='GET') return new Response(MOBILE_HTML,{headers:{
      'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',
      'content-security-policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
    }});
    if (!['/mcp','/api'].includes(url.pathname)) return json({error:'찾을 수 없습니다.'},404);
    if (request.method!=='POST') return json({error:'POST required'},405);
    if (url.pathname==='/api' && request.headers.get('origin')!==url.origin) return json({error:'허용되지 않은 요청입니다.'},403);
    if (!request.headers.get('content-type')?.startsWith('application/json')) return json({error:'JSON required'},415);
    if (Number(request.headers.get('content-length')||0)>64000) return json({error:'요청이 너무 큽니다.'},413);
    let body; try {const text=await request.text(); if(text.length>64000) return json({error:'요청이 너무 큽니다.'},413); body=JSON.parse(text);} catch {return json({error:'잘못된 JSON'},400);}
    const backend=createBackend(env.DB,owner);
    if (url.pathname==='/api') {
      try {if(body.name==='create_external_link_code') return json(await createExternalLinkCode(env.DB,owner)); return json(await backend(body.name,body.arguments||{}));} catch(error) {return json({error:error.message},400);}
    }
    const result=await handleRpc(body,backend);
    return result===null ? new Response(null,{status:202}) : json(result);
  }
};

