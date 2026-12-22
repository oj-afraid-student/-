import test from 'node:test';
import assert from 'node:assert/strict';
import { paperActions } from '../src/features/classroom/paper-actions.ts';

const ready = {
  busy: false,
  published: false,
  title: '力学',
  count: 4,
  saved: true,
  stage: 'review',
  paperConfirmed: true,
};
test('组卷提示覆盖缺少标题、题目和修改未保存', () => {
  const empty = paperActions({
    ...ready,
    title: '  ',
    count: 0,
    saved: false,
    paperConfirmed: false,
    stage: 'select',
  });
  assert.match(empty.save, /标题.*至少一道题/);
  assert.match(empty.publish, /保存草稿.*组卷预览.*发布确认/);
  assert.equal(paperActions({ ...ready, title: ' ', saved: false }).save, '请填写试卷标题。');
  assert.equal(paperActions({ ...ready, saved: false }).publish, '保存草稿');
});
test('任意题量均只需在预览页确认一次整卷', () => {
  assert.equal(paperActions({ ...ready, stage: 'select' }).publish, '打开「组卷预览」');
  for (const count of [1, 2, 100]) {
    assert.equal(paperActions({ ...ready, count }).publish, '');
    assert.deepEqual(paperActions({ ...ready, count, paperConfirmed: false }).prompts.publish, [
      '勾选整卷发布确认',
    ]);
  }
  assert.deepEqual(paperActions(ready), {
    save: '',
    publish: '',
    prompts: { save: [], publish: [], confirm: [] },
  });
});
test('处理中与已发布时两个按钮均有禁用说明', () => {
  for (const key of ['busy', 'published']) {
    const result = paperActions({ ...ready, [key]: true });
    assert.ok(result.save);
    assert.equal(result.save, result.publish);
  }
});

test('三类弹窗只列出当前操作尚缺的步骤', () => {
  const state = {
    ...ready,
    title: '',
    saved: false,
    paperConfirmed: false,
  };
  const { prompts } = paperActions(state);
  assert.deepEqual(prompts.save, ['填写试卷标题']);
  assert.deepEqual(prompts.confirm, []);
  assert.deepEqual(prompts.publish, ['填写试卷标题', '保存草稿', '勾选整卷发布确认']);
  assert.deepEqual(paperActions({ ...state, busy: true }).prompts.confirm, [
    '正在处理，请等待当前操作完成。',
  ]);
});
