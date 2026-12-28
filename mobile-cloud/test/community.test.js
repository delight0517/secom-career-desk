import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import app from '../dist/server/index.js';
export function database(){
  const db=new DatabaseSync(':memory:');
  for(const file of ['0000_records.sql','0001_community.sql'])db.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
  const prepare=sql=>({bind(...args){const s=db.prepare(sql);return {
    async first(){return s.get(...args)||null},
    async all(){return {results:s.all(...args)}},
    async run(){const r=s.run(...args);return {meta:{changes:Number(r.changes)}}}
  }}});
  return {prepare,async batch(statements){db.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
}
async function call(db,owner,name,args={}){
  const r=await app.fetch(new Request('https://example.test/api',{method:'POST',headers:{origin:'https://example.test','content-type':'application/json','oai-authenticated-user-id':owner},body:JSON.stringify({name,arguments:args})}),{DB:db});
  return {status:r.status,data:await r.json()};
}
test('profiles are opt-in and drafts do not replace published data',async()=>{
  const db=database();
  const profile=(await call(db,'alice','save_community_profile',{alias:'A',region:'대전',skills:'기획'})).data;
  assert.deepEqual((await call(db,'bob','search_community',{kind:'profile'})).data.entries,[]);
  assert.equal((await call(db,'alice','publish_community_profile',{})).status,400);
  await call(db,'alice','publish_community_profile',{confirm:'확인',draftHash:profile.draftHash});
  await call(db,'alice','save_community_profile',{alias:'B',region:'서울',skills:'개발'});
  assert.equal((await call(db,'bob','search_community',{kind:'profile',region:'대전'})).data.entries[0].alias,'A');
  await call(db,'alice','hide_community_entry',{kind:'profile',confirm:'확인'});
  assert.deepEqual((await call(db,'bob','search_community',{kind:'profile'})).data.entries,[]);
});
test('listings are isolated, published separately, and matched to private preferences',async()=>{
  const db=database();
  const d={kind:'job',title:'게임 기획자',region:'세종',alias:'스튜디오',description:'게임 기획 채용'};
  const saved=(await call(db,'alice','save_community_listing',d)).data;
  assert.equal((await call(db,'bob','publish_community_listing',{id:saved.id,confirm:'확인',draftHash:saved.draftHash})).status,400);
  assert.deepEqual((await call(db,'bob','search_community',{kind:'job'})).data.entries,[]);
  await call(db,'alice','publish_community_listing',{id:saved.id,confirm:'확인',draftHash:saved.draftHash});
  await call(db,'bob','save_settings',{targetRole:'게임 기획'});
  const matched=(await call(db,'bob','recommend_community_jobs')).data.entries;
  assert.equal(matched[0].id,saved.id);
  assert.ok(!('owner' in matched[0]));
  await call(db,'alice','save_community_listing',{...d,id:saved.id,title:'수정 초안'});
  assert.equal((await call(db,'bob','search_community',{kind:'job'})).data.entries[0].title,d.title);
  assert.equal((await call(db,'alice','publish_community_listing',{id:saved.id,confirm:'확인',draftHash:saved.draftHash})).status,400);
  await call(db,'alice','hide_community_entry',{kind:'listing',id:saved.id,confirm:'확인'});
  assert.deepEqual((await call(db,'bob','search_community',{kind:'job'})).data.entries,[]);
});
test('used prices and link codes are validated and not exposed through MCP',async()=>{
  const db=database();
  assert.equal((await call(db,'alice','save_community_listing',{kind:'job',title:'일',region:'대전',alias:'A',description:'설명',price:10})).status,400);
  const code=(await call(db,'alice','create_external_link_code')).data.code;
  assert.match(code,/^[a-f0-9]{64}$/);
  const row=await db.prepare('SELECT code_hash FROM community_link_codes WHERE owner=?').bind('alice').first();
  assert.notEqual(row.code_hash,code);
  const r=await app.fetch(new Request('https://example.test/mcp',{method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'alice'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'create_external_link_code'}})}),{DB:db});
  assert.equal((await r.json()).result.isError,true);
});
test('career tools use only the caller records',async()=>{
  const db=database();
  const a=(await call(db,'alice','save_application',{company:'스튜디오',role:'기획',deadline:'2026-12-29'})).data.record;
  await call(db,'alice','save_portfolio',{title:'기획서'});
  const prep=(await call(db,'alice','prepare_interview',{applicationId:a.id})).data;
  assert.equal(prep.portfolio[0].title,'기획서');
  assert.ok(prep.questions.length);
  assert.equal((await call(db,'bob','prepare_interview',{applicationId:a.id})).status,400);
  assert.equal((await call(db,'bob','career_action_plan',{days:14})).data.tasks.length,0);
});
