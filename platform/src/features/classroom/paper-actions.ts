type PaperState = {
  busy: boolean;
  published: boolean;
  title: string;
  count: number;
  saved: boolean;
  stage: 'select' | 'review';
  paperConfirmed: boolean;
};

export function paperActions(state: PaperState) {
  const { busy, published, title, count, saved, stage, paperConfirmed } = state;
  if (published || busy) {
    const notice = published
      ? '已发布，不能再修改或重复发布。学生仅收到题目版。'
      : '正在处理，请等待当前操作完成。';
    return {
      save: notice,
      publish: notice,
      prompts: { save: [notice], confirm: [notice], publish: [notice] },
    };
  }
  const missing = [];
  if (!title.trim()) missing.push('填写试卷标题');
  if (!count) missing.push('将至少一道题加入试题篮');
  const save = missing.length ? '请' + missing.join('并') + '。' : '';
  const steps = [];
  if (!saved || save) steps.push('保存草稿');
  if (stage !== 'review') steps.push('打开「组卷预览」');
  if (!paperConfirmed) steps.push('勾选整卷发布确认');
  return {
    save,
    publish: steps.join(' → '),
    prompts: { save: missing, confirm: [], publish: [...missing, ...steps] },
  };
}
