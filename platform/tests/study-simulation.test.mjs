import './helpers/server-loader.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { SimulationTask } = await import('@/features/study/simulation-task');
const { saveStudyReturn, readStudyReturn, studyLabInput, clearStudyReturns } =
  await import('@/features/study/study-return');

for (const subject of ['MATH', 'PHYSICS']) {
  test(subject + ' · 同题往返保留作答并复用请求，完成时通知题目页', async () => {
    const draft = { problem: { text: '第一题' }, answers: { 0: '初稿' }, selectedQuestion: 0 };
    const id = saveStudyReturn('student', draft, subject);
    const task = studyLabInput('student', id, subject).studyContext.simulation;
    const pending = Promise.withResolvers();
    let calls = 0;
    const run = () => {
      calls++;
      return pending.promise;
    };
    const job = task.start(draft, run);
    const updated = { ...draft, answers: { 0: '补充步骤' } };
    assert.equal(saveStudyReturn('student', updated, subject), id);
    const resumed = studyLabInput('student', id, subject);
    assert.equal(resumed.studyContext.progress, '补充步骤');
    assert.equal(resumed.studyContext.simulation.start(draft, run), job);
    assert.equal(task.snapshot(), 'running');
    assert.equal(studyLabInput('another', id, subject), undefined);
    assert.equal(
      readStudyReturn('student', id, subject === 'MATH' ? 'PHYSICS' : 'MATH'),
      undefined,
    );
    const other = saveStudyReturn('student', { ...draft, problem: { text: '第二题' } }, subject);
    assert.notEqual(id, other);
    assert.equal(
      studyLabInput('student', other, subject).studyContext.simulation.snapshot(),
      'idle',
    );
    const notices = [];
    const off = task.subscribe(() => notices.push(task.snapshot()));
    pending.resolve({ subject });
    await job.promise;
    assert.deepEqual(notices, ['ready']);
    assert.equal(calls, 1);
    assert.equal(studyLabInput('student', id, subject).studyContext.simulation.current, job);
    off();
    clearStudyReturns();
    assert.equal(studyLabInput('student', id, subject), undefined);
  });
}
test('失败后可手动重试，已取消的旧请求不能覆盖新结果', async () => {
  const task = new SimulationTask();
  const pending = Promise.withResolvers();
  const stale = task.start({}, () => pending.promise);
  task.cancel();
  assert.ok(stale.controller.signal.aborted);
  const failed = task.start({}, async () => {
    throw new Error('超时');
  });
  await assert.rejects(failed.promise, /超时/);
  assert.equal(task.snapshot(), 'failed');
  pending.resolve({});
  await stale.promise;
  assert.equal(task.snapshot(), 'failed');
  await task.start({}, async () => ({ subject: 'MATH' })).promise;
  assert.equal(task.snapshot(), 'ready');
});

test('圆锥例题可进入几何实验室，圆锥曲线不会误触发', async () => {
  const { isSpatialStudyProblem } = await import('@/features/geometry/spatial-study');
  const { studioExample } = await import('@/features/geometry/studio-examples');
  assert.equal(isSpatialStudyProblem(studioExample('cone').problem), true);
  assert.equal(
    isSpatialStudyProblem({
      title: '圆锥曲线',
      text: '求椭圆离心率',
      questions: [],
      conditions: [],
    }),
    false,
  );
});
