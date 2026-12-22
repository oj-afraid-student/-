import { useRef } from 'react';
import './teacher-help.css';

const steps = [
  [
    '创建班级，邀请学生',
    '在「班级工作台」创建班级，把 12 位班级码发给学生。学生在「我的班级」输入班级码加入。发布任务前，请先检查成员名单。',
  ],
  [
    '选题与排序',
    '进入班级，点击「备题与发布任务」。按学科、知识点、题型或难度筛选，预览后加入试题篮。在篮中调整题序或移除题目，切换学科会保留已选题目。',
  ],
  [
    '保存草稿',
    '填写试卷标题并加入至少一道题，点击「保存草稿」。离开前记得保存，之后可从「我的组卷记录」选择「继续组卷」。修改标题、题目或顺序后需要重新保存。',
  ],
  [
    '复核并发布',
    '点击「组卷预览」，核对学生版和解析版。在任一版本的卷末勾选一次整卷确认后，点击「确认并发布任务」。发布时在班的学生只收到题目，教师可在组卷记录中查看两个版本。',
  ],
  [
    '查看学情与批改',
    '返回班级，点击任务旁的「查看学情」。学生提交后，点击「查看作答」核对答案。对待复核题目选择复核结论，填写反馈并保存，得分和学情会随之更新。',
  ],
];

export function TeacherHelp() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="btn small teacher-help"
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
      >
        <span aria-hidden="true">?</span>帮助
      </button>
      <dialog
        className="teacher-guide"
        ref={ref}
        aria-labelledby="teacher-guide-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) ref.current?.close();
        }}
      >
        <div>
          <header>
            <h2 id="teacher-guide-title">教师端使用指南</h2>
            <button type="button" className="btn small" onClick={() => ref.current?.close()}>
              关闭
            </button>
          </header>
          <ol>
            {steps.map(([title, body]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </>
  );
}
