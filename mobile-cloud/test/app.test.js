import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import app from '../dist/server/index.js';

function database() {
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../drizzle/0000_records.sql',import.meta.url),'utf8'));
  return {prepare(sql){return {bind(...args){const s=db.prepare(sql);return {
    async first(){return s.get(...args)||null},
    async all(){return {results:s.all(...args)}},
    async run(){return s.run(...args)}
  }}}}};
}
const env=()=>({DB:database()});
async function request(env,path,body,owner='user-a',origin='https://example.test') {
  const headers={'content-type':'application/json',origin};
  if(owner)headers['oai-authenticated-user-id']=owner;
  return app.fetch(new Request('https://example.test'+path,{method:'POST',headers,body:JSON.stringify(body)}),env);
}
async function call(e,name,args={},owner='user-a') {
  const r=await request(e,'/api',{name,arguments:args},owner);
  return {status:r.status,body:await r.json()};
}
test('requires identity and same-origin browser writes',async()=>{
  const e=env();
  assert.equal((await request(e,'/api',{name:'get_settings'},'')).status,401);
  assert.equal((await request(e,'/api',{name:'get_settings'},'user-a','https://evil.test')).status,403);
});
test('records are isolated and searchable; updates persist',async()=>{
  const e=env();
  const created=await call(e,'save_application',{company:'카페',role:'바리스타'});
  assert.equal(created.status,200);
  await call(e,'save_application',{id:created.body.record.id,status:'면접'});
  assert.equal((await call(e,'search_records',{query:'카페'},'user-b')).body.records.application.length,0);
  assert.equal((await call(e,'search_records',{kind:'application'})).body.records.application[0].status,'면접');
  assert.equal((await call(e,'save_application',{id:created.body.record.id,status:'합격'},'user-b')).status,400);
});
test('shift pay handles overnight and validates dates',async()=>{
  const e=env();
  assert.equal((await call(e,'save_shift',{company:'카페',date:'2026-12-28',start:'22:00',end:'02:00',hourlyWage:11000,breakMinutes:30,state:'근무함'})).status,200);
  assert.equal((await call(e,'estimate_pay',{month:'2026-12'})).body.total,38500);
  assert.equal((await call(e,'save_shift',{company:'카페',date:'2026-02-30',start:'10:00',end:'12:00'})).status,400);
});
test('MCP discovers tools and calls settings on the same store',async()=>{
  const e=env();
  await call(e,'save_settings',{targetRole:'게임 기획'});
  const r=await request(e,'/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_settings',arguments:{}}});
  assert.equal((await r.json()).result.structuredContent.settings.targetRole,'게임 기획');
  const l=await request(e,'/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'});
  const names=(await l.json()).result.tools.map(t=>t.name);
  assert.ok(names.includes('get_settings')&&names.includes('search_community'));
});
test('mobile script parses',()=>{
  const html=readFileSync(new URL('../worker/mobile.html',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../worker/community-ui.js',import.meta.url),'utf8');
  const page=html.replace('/* COMMUNITY_UI */',ui);
  new vm.Script(page.slice(page.indexOf('<script>')+8,page.indexOf('</script>')));
});

