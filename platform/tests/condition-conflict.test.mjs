import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const { coincidentEdgeConflict } = await import('../src/features/geometry/condition-conflict.ts');
test('positive chained edge length conflicts with an assertion of spatial coincidence', () => {
  const lengths = 'AA₁=BB₁=CC₁=1';
  assert.match(coincidentEdgeConflict([lengths, '图中A与A₁重合为同一个顶点表示位置']), /AA1 = 1/);
  assert.match(coincidentEdgeConflict([lengths, 'B_1与B重合']), /B1B = 1/);
  for (const observation of ['A与A₁的投影重合', 'C与C₁不重合', '翻折后A与A₁重合'])
    assert.equal(coincidentEdgeConflict([lengths, observation]), undefined);
});
test('text import keeps only quoted conditions and excludes unverified diagram claims', async () => {
  const { parseTranscript } = await import('../src/server/ai/transcription.ts');
  const transcript = {
    title: '棱台',
    text: '侧棱 AA₁=BB₁=CC₁=1，求体积。',
    conditions: ['AA₁=BB₁=CC₁=1', 'A与A₁重合', '底面ABCD为菱形'],
    questions: ['求体积'],
    uncertainties: [],
    diagram: [{ claim: 'A与A₁重合' }],
  };
  const result = parseTranscript(transcript, '底面ABCD为菱形');
  assert.equal(result.success, true);
  assert.deepEqual(result.data.conditions, ['AA₁=BB₁=CC₁=1', '底面ABCD为菱形']);
  assert.equal(result.data.diagram, undefined);
});
