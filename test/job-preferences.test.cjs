const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../renderer/job-preferences-core.js');
test('valid dates and inclusive residence periods', () => {
  assert.equal(c.dateOK('2027-02-30'), false);
  const r = c.residence({id:'1',label:'집',area:'조치원',start:'2027-01-01',end:'2027-01-31'});
  assert.equal(c.activeResidences([r], '2027-01-31').length, 1);
  assert.equal(c.activeResidences([r], '2027-02-01').length, 0);
  assert.throws(() => c.residence({...r, end:'2026-12-31'}));
});
test('feedback and hard constraints', () => {
  const p = {skills:'코딩,앱',maxMinutes:120,minPay:12000,mode:'대면'};
  const a = {id:'a',title:'코딩 앱 강사',minutes:130,pay:11000,mode:'대면'};
  assert.equal(c.rank(a,p,{a:{rating:'제외'}}).reasons.length,3);
  assert.equal(c.rank({...a,minutes:null,pay:null},p).needsCheck,true);
  assert.ok(c.rank({...a,minutes:30,pay:15000},p,{a:{rating:'좋아요'}}).score > c.rank(a,p).score);
});
test('calendar intervals use exclusive endpoints', () => {
  const o=[{startAt:'2027-01-01T10:00:00Z',endAt:'2027-01-01T11:00:00Z'}];
  assert.equal(c.overlaps('2027-01-01T11:00:00Z','2027-01-01T12:00:00Z',o).length,0);
  assert.equal(c.overlaps('2027-01-01T10:30:00Z','2027-01-01T12:00:00Z',o).length,1);
});
test('temporary home takes precedence within its dates', () => {
  const list = [
    {priority:'primary',start:'2027-01-01',end:'2027-12-31',area:'조치원'},
    {priority:'second',start:'2027-02-01',end:'2027-02-14',area:'대전'}
  ];
  assert.equal(c.activeResidences(list,'2027-02-10')[0].area,'대전');
  assert.equal(c.activeResidences(list,'2027-02-15')[0].area,'조치원');
});
test('calendar service duration is supported', () => {
  assert.equal(c.overlaps('2027-01-01T10:30:00Z','2027-01-01T11:30:00Z',
    [{startAt:'2027-01-01T10:00:00Z',durationMinutes:60}]).length,1);
});
