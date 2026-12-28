import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import app from '../dist/server/index.js';
import gateway from '../gateway/worker.js';
import {geminiDeclarations,executeGeminiCall} from '../gateway/gemini-tools.mjs';
function database(){
  const db=new DatabaseSync(':memory:');
  for(const f of ['0000_records.sql','0001_community.sql'])db.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
  return {prepare(sql){return {bind(...a){const s=db.prepare(sql);return {
    async first(){return s.get(...a)||null},async all(){return {results:s.all(...a)}},
    async run(){return {meta:{changes:Number(s.run(...a).changes)}}}
  }}}},async batch(stmts){db.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
}
const enc=x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url');
test('gateway verifies JWT, links once, enforces scopes and maps the same account',async()=>{
  const db=database(),env={DB:db,PUBLIC_ORIGIN:'https://gateway.test',OAUTH_ISSUER:'https://issuer.test',OAUTH_AUDIENCE:'secom',OAUTH_JWKS_URL:'https://issuer.test/jwks'};
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'one',alg:'RS256',use:'sig'};
  const sign=async(scope,sub='alice',aud='secom')=>{
    const h=enc({alg:'RS256',kid:'one'}),p=enc({iss:env.OAUTH_ISSUER,sub,aud,scope,exp:Math.floor(Date.now()/1000)+600});
    const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(h+'.'+p));
    return h+'.'+p+'.'+Buffer.from(sig).toString('base64url');
  };
  const mobile=async(name,args={})=>{
    const r=await app.fetch(new Request('https://site.test/api',{method:'POST',headers:{origin:'https://site.test','content-type':'application/json','oai-authenticated-user-id':'site-alice'},body:JSON.stringify({name,arguments:args})}),env);
    return r.json();
  };
  const fetchOriginal=globalThis.fetch;
  globalThis.fetch=async url=>String(url)===env.OAUTH_JWKS_URL?Response.json({keys:[jwk]}):fetchOriginal(url);
  const invoke=async(path,token,body)=>{
    const headers={'content-type':'application/json'};if(token)headers.authorization='Bearer '+token;
    return gateway.fetch(new Request(env.PUBLIC_ORIGIN+path,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})}),env);
  };
  try{
    const code=(await mobile('create_external_link_code')).code;
    const token=await sign('secom:read secom:write secom:link');
    assert.equal((await invoke('/v1/tools',null)).status,401);
    assert.equal((await invoke('/v1/tools',await sign('secom:read','alice','wrong'))).status,401);
    assert.equal((await invoke('/v1/link',token,{code})).status,200);
    assert.equal((await invoke('/v1/link',await sign('secom:link','bob'),{code})).status,400);
    const read=await sign('secom:read');
    assert.equal((await invoke('/v1/call',read,{name:'save_settings',arguments:{targetRole:'기획'}})).status,403);
    assert.equal((await invoke('/v1/call',token,{name:'save_settings',arguments:{targetRole:'기획'}})).status,200);
    assert.equal((await mobile('get_settings')).settings.targetRole,'기획');
    assert.equal((await invoke('/v1/call',token,{name:'create_external_link_code'})).status,403);
    const catalog=await (await invoke('/v1/tools',read)).json();
    assert.ok(geminiDeclarations(catalog.tools).some(t=>t.name==='search_community'));
    await assert.rejects(()=>executeGeminiCall(env.PUBLIC_ORIGIN,token,catalog.tools,{name:'save_settings',args:{}}),/승인/);
  }finally{globalThis.fetch=fetchOriginal}
});
