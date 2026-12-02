const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../learning_tracker.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
function model(records = {}) {
  const context = { localStorage: { getItem: () => JSON.stringify({ version: 2, data: records }) } };
  vm.createContext(context);
  vm.runInContext(script.slice(0, script.indexOf("$('prev').onclick=")), context);
  return expression => JSON.parse(JSON.stringify(vm.runInContext(expression, context)));
}
test('fixed plans never include the former flexible work-hour task', () => {
  const run = model();
  assert.equal(run('START'), '2026-12-03');
  assert.deepEqual(run("plan('2026-12-02')"), []);
  assert.equal(run("clamp('2026-12-02')"), '2026-12-03');
  assert.equal(run("allDates.some(s=>plan(s).some(t=>t.id==='work'||t.name==='自主安排'))"), false);
  const weekday = run("plan('2026-12-03')");
  assert.deepEqual(weekday.map(t => [t.id, t.min]), [['am', 25], ['mid', 25], ['pm', 120], ['review', 30]]);
  assert.equal(run("aggregate(['2026-12-03']).planned"), 200);
  assert.equal(run("aggregate(['2026-12-04']).planned"), 50);
});
test('completed old work hours become actual extra time without adding pending tasks', () => {
  const run = model({ '2026-12-03': {
    tasks: { am: { status: 'done', min: 25, name: '专技岗学习' }, mid: { status: 'skipped', min: 25, name: '行测刷题' }, work: { status: 'done', min: 45, name: '自主安排' } },
    extra: [{ name: '行测刷题', min: 10 }], note: '原笔记'
  } });
  const a = run("aggregate(['2026-12-03'])");
  assert.equal(a.planned, 200); assert.equal(a.actual, 80); assert.equal(a.extra, 55);
  assert.equal(a.pending, 150); assert.equal(a.skipped, 25); assert.equal(a.freeActual, 45);
  assert.equal(a.hcActual, 10); assert.equal(a.donePlan, 25);
});
test('old skipped or pending flexible tasks add neither skipped nor pending workload', () => {
  for (const status of ['skipped', 'pending']) {
    const run = model({ '2026-12-03': { tasks: { work: { status, min: 60, name: '自主安排' } }, extra: [], note: '' } });
    const a = run("aggregate(['2026-12-03'])");
    assert.equal(a.planned, 200); assert.equal(a.pending, 200); assert.equal(a.actual, 0); assert.equal(a.skipped, 0);
  }
});
test('projection does not mutate or duplicate stored records across renders', () => {
  const records = { '2026-12-03': { tasks: { work: { status: 'done', min: 35, name: '自主安排' } }, extra: [{ name: '行测视频', min: 20 }], note: '保留这条笔记' } };
  const run = model(records);
  for (let i = 0; i < 3; i++) {
    assert.equal(run("extraRecords('2026-12-03').length"), 2);
    assert.equal(run("aggregate(['2026-12-03']).extra"), 55);
  }
  assert.deepEqual(run('data'), records);
});
test('new voluntary study only raises actual and extra time', () => {
  const run = model({ '2026-12-03': { tasks: {}, extra: [{ name: '行测视频', min: 20 }], note: '' } });
  const a = run("aggregate(['2026-12-03'])");
  assert.equal(a.planned, 200); assert.equal(a.pending, 200); assert.equal(a.actual, 20); assert.equal(a.extra, 20);
});
test('old records before the new start are retained without becoming a backlog', () => {
  const records = { '2026-11-27': { tasks: { work: { status: 'done', min: 60, name: '自主安排' } }, extra: [], note: '旧记录' } };
  const run = model(records);
  assert.deepEqual(run('data'), records);
  assert.equal(run('aggregate(allDates).actual'), 0);
});
