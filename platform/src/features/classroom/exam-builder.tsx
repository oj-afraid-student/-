'use client';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { request, errorMessage } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import { PageHead, questionTypeLabels } from '@/shared/ui/common';
import type { BankEntry, TaskPaper } from '@/shared/contracts/paper';
import { QuestionSelector } from './question-selector';
import { PaperSheet } from './paper-preview';
type Task = { id: string; title: string; publishedAt: string | null; revision: number };
type Draft = Task & { questions: BankEntry[] };
export function TaskEditor({ classId }: { classId: string }) {
  const base = `/teacher/classrooms/${classId}/tasks`;
  const classroom = useResource(
    useCallback(
      (signal: AbortSignal) =>
        request<{ classroom: { name: string; memberCount: number } }>(
          '/api/v1',
          `/teacher/classrooms/${classId}`,
          { signal },
        ),
      [classId],
    ),
  );
  const tasks = useResource(
    useCallback((signal: AbortSignal) => request<Task[]>('/api/v1', base, { signal }), [base]),
  );
  const [title, setTitle] = useState(''),
    [selected, setSelected] = useState<BankEntry[]>([]),
    [checked, setChecked] = useState<string[]>([]),
    [current, setCurrent] = useState<{ id: string; revision: number } | null>(null),
    [saved, setSaved] = useState(false),
    [published, setPublished] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [stage, setStage] = useState<'select' | 'review'>('select'),
    [selectorKey, setSelectorKey] = useState(0),
    [edition, setEdition] = useState<'student' | 'analysis'>('student'),
    [paperConfirmed, setPaperConfirmed] = useState(false),
    [clearConfirm, setClearConfirm] = useState(false);
  function changed() {
    setSaved(false);
    setPaperConfirmed(false);
  }
  function add(q: BankEntry) {
    if (
      busy ||
      published ||
      selected.length >= 100 ||
      selected.some((s) => s.versionId === q.versionId)
    )
      return;
    setSelected([...selected, q]);
    changed();
  }
  function remove(id: string) {
    setSelected(selected.filter((q) => q.versionId !== id));
    setChecked(checked.filter((q) => q !== id));
    changed();
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= selected.length || from === to) return;
    const list = [...selected];
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    setSelected(list);
    changed();
  }
  async function load(id: string) {
    setBusy(true);
    setError('');
    try {
      const d = await request<Draft>('/api/v1', `${base}/${id}/draft`);
      setTitle(d.title);
      setSelected(d.questions);
      setChecked([]);
      setCurrent(d);
      setSaved(true);
      setPublished(!!d.publishedAt);
      setPaperConfirmed(false);
      setStage(d.publishedAt ? 'review' : 'select');
      setSelectorKey((key) => key + 1);
      setEdition('student');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || published) return;
    setBusy(true);
    setError('');
    try {
      const d = await request<{ id: string; revision: number }>(
        '/api/v1',
        current ? `${base}/${current.id}/draft` : base,
        {
          method: 'POST',
          body: {
            title,
            versionIds: selected.map((q) => q.versionId),
            ...(current ? { revision: current.revision } : {}),
          },
        },
      );
      setCurrent(d);
      setSaved(true);
      tasks.retry();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (
      busy ||
      published ||
      !current ||
      !saved ||
      !paperConfirmed ||
      !selected.length ||
      checked.length !== selected.length
    )
      return;
    setBusy(true);
    setError('');
    try {
      await request('/api/v1', `${base}/${current.id}/publish`, {
        method: 'POST',
        body: { revision: current.revision, confirmed: true },
      });
      setPublished(true);
      tasks.retry();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const paper: TaskPaper = {
    id: current?.id ?? '',
    title,
    publishedAt: published ? 'published' : null,
    edition,
    questions: selected.map((q) => ({
      question: q.question,
      ...(edition === 'analysis' ? { reference: q.reference } : {}),
    })),
  };
  const hint = published
    ? '已发布，学生收到题目版。两版试卷均可在任务记录中回看。'
    : !title.trim()
      ? '请填写试卷标题。'
      : !selected.length
        ? '请先加入题目。'
        : !saved
          ? '当前试卷有未保存的修改，请先保存草稿。'
          : checked.length !== selected.length
            ? `请在解析版中逐题复核，还剩 ${selected.length - checked.length} 题。`
            : !paperConfirmed
              ? '请核对整卷预览并勾选发布确认。'
              : '全部核对完成，可以发布给当前班级。';
  return (
    <div className="task-editor exam-builder">
      <PageHead
        title="题库选题 · 组卷发放"
        description="先选学科，再按单元和知识点挑题。切换学科会保留试题篮中的题目。"
      />
      <div className="paper-toolbar">
        <Link className="task-text-link" href={`/teacher/classes/${classId}`}>
          ← 返回班级与学情
        </Link>
        <a className="btn" href="#exam-basket" onClick={() => setStage('select')}>
          试题篮 · {selected.length} 题
        </a>
      </div>
      <div className="paper-class-context">
        发放班级：<strong>{classroom.data?.classroom.name ?? '正在读取班级…'}</strong>
        {classroom.data && (
          <span>
            {' '}
            · 当前 {classroom.data.classroom.memberCount} 名学生，发布时固定当时的成员名单。
          </span>
        )}
        {classroom.error && (
          <p role="alert">
            {classroom.error}
            <button className="btn" onClick={classroom.retry}>
              重试班级信息
            </button>
          </p>
        )}
      </div>
      <details className="panel saved-papers">
        <summary>我的组卷记录 · {tasks.data?.length ?? 0} 份</summary>
        {tasks.loading && <p>正在读取…</p>}
        {tasks.error && (
          <p role="alert">
            {tasks.error}
            <button className="btn" onClick={tasks.retry}>
              重试
            </button>
          </p>
        )}
        {tasks.data?.map((t) => (
          <div className="task-saved-row" key={t.id}>
            <div className="task-row-copy">
              <strong>{t.title}</strong>
              <span className="task-status">{t.publishedAt ? '已发布' : '草稿'}</span>
            </div>
            <button className="btn" disabled={busy} onClick={() => void load(t.id)}>
              {t.publishedAt ? '查看整卷' : '继续组卷'}
            </button>
            <Link className="btn" href={`/teacher/classes/${classId}/tasks/${t.id}/paper`}>
              学生版 / 解析版
            </Link>
            {t.publishedAt && (
              <Link className="task-text-link" href={`/teacher/classes/${classId}/tasks/${t.id}`}>
                学情
              </Link>
            )}
          </div>
        ))}
        <button
          className="btn"
          disabled={busy}
          onClick={() => {
            setCurrent(null);
            setTitle('');
            setSelected([]);
            setChecked([]);
            setSaved(false);
            setPublished(false);
            setPaperConfirmed(false);
            setStage('select');
            setSelectorKey((key) => key + 1);
            setError('');
          }}
        >
          ＋ 新建试卷
        </button>
        <p className="field-hint">新建或打开另一份试卷会替换当前未保存的编辑。</p>
      </details>
      {error && (
        <p className="panel" role="alert">
          {error}
        </p>
      )}
      <div className="paper-stage-bar" aria-label="组卷流程">
        <button
          className={`btn ${stage === 'select' ? 'primary' : ''}`}
          aria-current={stage === 'select' ? 'step' : undefined}
          onClick={() => setStage('select')}
        >
          1 分类选题与排序
        </button>
        <button
          className={`btn ${stage === 'review' ? 'primary' : ''}`}
          disabled={!selected.length}
          aria-current={stage === 'review' ? 'step' : undefined}
          onClick={() => {
            setStage('review');
            setEdition('student');
          }}
        >
          2 整卷预览与复核
        </button>
        <span>3 确认发布</span>
      </div>
      <label className="field paper-title-field">
        试卷标题
        <input
          value={title}
          maxLength={120}
          disabled={busy || published}
          placeholder="例如：高二立体几何单元练习"
          onChange={(e) => {
            setTitle(e.target.value);
            changed();
          }}
        />
      </label>
      <div hidden={stage !== 'select'}>
        <div className="paper-workbench">
          <QuestionSelector
            key={selectorKey}
            selected={selected}
            onAdd={add}
            disabled={busy || published}
          />
          <aside className="panel paper-basket" id="exam-basket">
            <div className="paper-basket-heading">
              <h2>
                试题篮 <span>{selected.length}</span>
              </h2>
              <span>最多100题</span>
            </div>
            <p className="task-row-meta">按下列顺序组成试卷，跨页选题不会清空。</p>
            {!selected.length && (
              <p className="paper-empty">选择学科后，点击题目下方的「加入试题篮」。</p>
            )}
            <ol className="basket-list">
              {selected.map((q, i) => (
                <li key={q.versionId}>
                  <div>
                    <span className="basket-number">{i + 1}</span>
                    <strong>{q.question.title}</strong>
                  </div>
                  <p className="task-row-meta">
                    {q.question.id} · {questionTypeLabels[q.question.type]}
                  </p>
                  <div className="basket-actions">
                    <button
                      className="btn"
                      aria-label={`上移第${i + 1}题`}
                      disabled={busy || published || i === 0}
                      onClick={() => move(i, i - 1)}
                    >
                      ↑
                    </button>
                    <button
                      className="btn"
                      aria-label={`下移第${i + 1}题`}
                      disabled={busy || published || i === selected.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      ↓
                    </button>
                    <label>
                      移至
                      <select
                        aria-label={`第${i + 1}题移至`}
                        value={i}
                        disabled={busy || published}
                        onChange={(e) => move(i, Number(e.target.value))}
                      >
                        {selected.map((_, j) => (
                          <option key={j} value={j}>
                            第{j + 1}题
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="btn task-remove"
                      disabled={busy || published}
                      onClick={() => remove(q.versionId)}
                    >
                      移除
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            {!published && selected.length > 0 && (
              <>
                <button
                  className="task-text-link"
                  disabled={busy}
                  onClick={() => setClearConfirm(!clearConfirm)}
                >
                  清空试题篮
                </button>
                {clearConfirm && (
                  <div className="paper-clear-confirm">
                    <p>清空当前所选题目？已保存的草稿暂不改变。</p>
                    <button
                      className="btn"
                      onClick={() => {
                        setSelected([]);
                        setChecked([]);
                        setClearConfirm(false);
                        changed();
                      }}
                    >
                      确认清空
                    </button>
                    <button className="btn" onClick={() => setClearConfirm(false)}>
                      取消
                    </button>
                  </div>
                )}
              </>
            )}
            <button
              className="btn primary basket-preview"
              disabled={!selected.length}
              onClick={() => {
                setStage('review');
                setEdition('student');
              }}
            >
              组卷预览 →
            </button>
          </aside>
        </div>
      </div>
      {stage === 'review' && (
        <>
          <div className="paper-toolbar">
            <div role="tablist" aria-label="整卷版本">
              <button
                className="btn"
                role="tab"
                aria-selected={edition === 'student'}
                onClick={() => setEdition('student')}
              >
                学生版 · 仅题目
              </button>
              <button
                className="btn"
                role="tab"
                aria-selected={edition === 'analysis'}
                onClick={() => setEdition('analysis')}
              >
                解析版 · 教师参考
              </button>
            </div>
            <button className="btn" onClick={() => window.print()}>
              打印当前版本 / 另存PDF
            </button>
            <button className="btn" onClick={() => setStage('select')}>
              返回调整试题
            </button>
          </div>
          <PaperSheet paper={paper} />
          {!published && edition === 'analysis' && (
            <section className="panel paper-review-list">
              <h2>
                逐题复核 · {checked.length}/{selected.length}
              </h2>
              {selected.map((q, i) => (
                <label className="task-review-check" key={q.versionId}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={checked.includes(q.versionId)}
                    onChange={(e) => {
                      setChecked(
                        e.target.checked
                          ? [...checked, q.versionId]
                          : checked.filter((v) => v !== q.versionId),
                      );
                      setPaperConfirmed(false);
                    }}
                  />
                  第{i + 1}题 {q.question.title}：已核对题意、答案、解析与配图
                </label>
              ))}
            </section>
          )}
          {!published && (
            <label className="task-review-check">
              <input
                type="checkbox"
                disabled={busy || checked.length !== selected.length}
                checked={paperConfirmed}
                onChange={(e) => setPaperConfirmed(e.target.checked)}
              />
              已核对学生版与解析版，确认按当前题序向班级发布题目
            </label>
          )}
        </>
      )}
      <footer className="panel paper-publish-bar">
        <div>
          <strong>
            {published ? '已发布' : saved ? '草稿已保存' : '组卷中'} · {selected.length}题
          </strong>
          <p className="task-row-meta" role="status">
            {hint}
          </p>
        </div>
        <div className="paper-actions">
          <button
            className="btn"
            disabled={busy || published || !title.trim() || !selected.length}
            onClick={() => void save()}
          >
            {busy ? '正在处理…' : '保存草稿'}
          </button>
          <button
            className="btn primary"
            disabled={
              busy ||
              published ||
              stage !== 'review' ||
              !saved ||
              !paperConfirmed ||
              !selected.length ||
              checked.length !== selected.length
            }
            onClick={() => void publish()}
          >
            确认并发布任务
          </button>
          {current && saved && (
            <Link className="btn" href={`/teacher/classes/${classId}/tasks/${current.id}/paper`}>
              查看保存的两版试卷
            </Link>
          )}
        </div>
      </footer>
      {published && current && (
        <p role="status">
          任务已发布，学生仅收到题目。
          <Link className="task-text-link" href={`/teacher/classes/${classId}/tasks/${current.id}`}>
            查看班级学情
          </Link>
        </p>
      )}
    </div>
  );
}
