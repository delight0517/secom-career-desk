const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../renderer/creator-core.js');
test('classifies user feedback', () => {
  assert.deepEqual(core.classify('썸네일과 카메라 구도가 답답하고 대본이 필요해'), ['hook','wide','script']);
});
test('unknown feedback remains unclassified', () => {
  assert.deepEqual(core.classify('다시 생각해 보기'), []);
});
test('plan contains script, results and privacy checks', () => {
  const p = core.plan({topic:'골목 걷기',place:'부산',payoff:'스케치'},[]);
  assert.equal(p.scenes.length,6);
  assert.ok(p.scenes.every(s => s.ko && s.en && s.shot));
  assert.ok(p.rules.some(r => r.includes('와이드')));
  assert.ok(p.checks.some(r => r.includes('동의')));
});
test('normalization rejects unknown keys', () => {
  assert.deepEqual(core.normalizeRules(['wide','wide','bad']),['wide']);
});
test('audit flags incomplete drafts', () => {
  assert.deepEqual(core.audit(core.plan({},[])),[]);
  assert.ok(core.audit({title:'test',scenes:[{shot:'손'}]}).length >= 2);
});
test('feedback is carried to review checklist', () => {
  const p=core.plan({},[{text:'소리가 너무 작다',keys:['sound']}]);
  assert.ok(p.checks.some(c=>c.includes('소리가 너무 작다')));
  assert.ok(p.rules[0].includes('소리'));
});
test('food and life formats adapt title and scenes', () => {
  const food=core.plan({mode:'food',place:'Busan'},[]);
  const life=core.plan({mode:'life',place:'Busan',topic:'독서'},[]);
  assert.match(food.title,/Eat/);
  assert.match(life.title,/Day/);
  assert.deepEqual(core.audit(food),[]);
  assert.deepEqual(core.audit(life),[]);
});
test('MCP lists and invokes storyboard tool', async () => {
  const {createMcpDispatcher}=require('../secom-mcp-core.cjs');
  const d=createMcpDispatcher({callTool:async (_name,args)=>core.plan(args,[])});
  const rpc=(method,params)=>d.handle({jsonrpc:'2.0',id:1,method,params});
  const list=await rpc('tools/list',{});
  assert.ok(list.result.tools.some(t=>t.name==='create_youtube_storyboard'));
  const result=await rpc('tools/call',{name:'create_youtube_storyboard',arguments:{topic:'골목',place:'부산'}});
  assert.ok(result.result.structuredContent.scenes.length);
});
