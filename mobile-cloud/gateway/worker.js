// Optional Cloudflare gateway. Configure OAuth and bind DB to the SAME D1 database as the mobile app.
import app from '../dist/server/index.js';
const reply=(v,status=200,headers={})=>Response.json(v,{status,headers:{'cache-control':'no-store',...headers}});
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)));
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('')}
async function identity(request,env){
  if(!env.OAUTH_ISSUER||!env.OAUTH_AUDIENCE||!env.OAUTH_JWKS_URL)throw Error('OAuth configuration missing');
  const url=new URL(env.OAUTH_JWKS_URL);if(url.protocol!=='https:')throw Error('Invalid JWKS URL');
  const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
  if(!token)throw Error('Missing token');
  const [h,p,s]=token.split('.'),head=parse(h),claims=parse(p);
  if(head.alg!=='RS256'||!head.kid||head.crit)throw Error('Invalid algorithm');
  const res=await fetch(url,{redirect:'error'});if(!res.ok)throw Error('JWKS unavailable');
  const jwks=await res.json(),jwk=jwks.keys?.find(k=>k.kid===head.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
  if(!jwk)throw Error('Unknown key');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),new TextEncoder().encode(h+'.'+p)))throw Error('Invalid signature');
  const t=Math.floor(Date.now()/1000),aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(claims.iss!==env.OAUTH_ISSUER||!aud.includes(env.OAUTH_AUDIENCE)||typeof claims.sub!=='string'||!claims.sub||
    !Number.isFinite(claims.exp)||claims.exp<=t||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>t)))throw Error('Invalid claims');
  return {principal:await hash(JSON.stringify([claims.iss,claims.sub])),scopes:new Set(typeof claims.scope==='string'?claims.scope.split(/\s+/):[])};
}
async function internal(env,owner,path,body){
  return app.fetch(new Request('https://secom.internal'+path,{method:'POST',headers:{
    'content-type':'application/json','origin':'https://secom.internal','oai-authenticated-user-id':owner
  },body:JSON.stringify(body)}),env);
}
async function definitions(env){
  const r=await internal(env,'tool-catalog','/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'});
  return (await r.json()).result.tools;
}
function unauthorized(env){return reply({error:'인증이 필요합니다.'},401,{'www-authenticate':'Bearer resource_metadata="'+env.PUBLIC_ORIGIN+'/.well-known/oauth-protected-resource"'});}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!env.PUBLIC_ORIGIN||url.origin!==env.PUBLIC_ORIGIN||!env.OAUTH_ISSUER)return reply({error:'Gateway configuration required'},503);
    if(url.pathname==='/.well-known/oauth-protected-resource'&&request.method==='GET')
      return reply({resource:env.PUBLIC_ORIGIN,authorization_servers:[env.OAUTH_ISSUER],scopes_supported:['secom:read','secom:write','secom:link']});
    let auth;try{auth=await identity(request,env)}catch{return unauthorized(env)}
    if(url.pathname==='/v1/link'&&request.method==='POST'){
      if(!auth.scopes.has('secom:link'))return reply({error:'연결 권한이 필요합니다.'},403);
      if(Number(request.headers.get('content-length')||0)>2048)return reply({error:'요청이 너무 큽니다.'},413);
      let data;try{const text=await request.text();if(text.length>2048)throw Error();data=JSON.parse(text);if(!data||typeof data!=='object')throw Error()}catch{return reply({error:'잘못된 요청'},400)}
      if(typeof data.code!=='string'||!/^[a-f0-9]{64}$/.test(data.code))return reply({error:'연결 코드가 올바르지 않습니다.'},400);
      const hashValue=await hash(data.code);
      try{
        const results=await env.DB.batch([
          env.DB.prepare('INSERT INTO community_external_links(principal,owner) SELECT ?,owner FROM community_link_codes WHERE code_hash=? AND expires_at>?').bind(auth.principal,hashValue,Date.now()),
          env.DB.prepare('DELETE FROM community_link_codes WHERE code_hash=? AND EXISTS(SELECT 1 FROM community_external_links WHERE principal=?)').bind(hashValue,auth.principal)
        ]);
        if(!results[0].meta.changes)return reply({error:'코드가 만료되었거나 이미 사용되었습니다.'},400);
        return reply({linked:true});
      }catch{return reply({error:'이미 연결된 계정입니다.'},409)}
    }
    const link=await env.DB.prepare('SELECT owner FROM community_external_links WHERE principal=?').bind(auth.principal).first();
    if(!link)return reply({error:'모바일 세콤에서 연결 코드를 만들어 계정을 연결하세요.'},403);
    const tools=await definitions(env);
    if(url.pathname==='/v1/tools'&&request.method==='GET'){
      if(!auth.scopes.has('secom:read'))return reply({error:'조회 권한이 필요합니다.'},403);
      return reply({tools});
    }
    if(!['/mcp','/v1/call'].includes(url.pathname)||request.method!=='POST')return reply({error:'찾을 수 없습니다.'},404);
    if(Number(request.headers.get('content-length')||0)>64000)return reply({error:'요청이 너무 큽니다.'},413);
    let body;try{const text=await request.text();if(text.length>64000)return reply({error:'요청이 너무 큽니다.'},413);body=JSON.parse(text)}catch{return reply({error:'잘못된 JSON'},400)}
    if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'잘못된 요청'},400);
    if(url.pathname==='/mcp'&&body.method!=='tools/call'){
      if(!auth.scopes.has('secom:read')||!['server/discover','initialize','notifications/initialized','ping','tools/list'].includes(body.method))return reply({error:'허용되지 않은 요청'},403);
      return internal(env,link.owner,'/mcp',body);
    }
    const name=url.pathname==='/mcp'?body.params?.name:body.name;
    const def=tools.find(t=>t.name===name);
    if(!def||!auth.scopes.has(def.annotations?.readOnlyHint?'secom:read':'secom:write'))return reply({error:'도구 권한이 없습니다.'},403);
    return internal(env,link.owner,url.pathname==='/mcp'?'/mcp':'/api',body);
  }
};
