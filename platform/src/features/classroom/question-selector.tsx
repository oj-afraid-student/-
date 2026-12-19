'use client';
import { useCallback, useState } from 'react';
import { request } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import { MathText, questionTypeLabels, difficultyLabels } from '@/shared/ui/common';
import { QuestionContent, QuestionStructure } from '@/features/practice/question-renderer';
import type { Subject } from '@/shared/contracts';
import type { BankEntry, BankFilter, BankPage, BankUnit } from '@/shared/contracts/paper';
import { groupBankUnits } from './question-groups';

const initial: Omit<BankFilter, 'subject'> = {
  unitId: '',
  knowledgeId: '',
  keyword: '',
  type: '',
  difficulty: '',
  page: 1,
  pageSize: 10,
};
type SelectorProps = {
  selected: BankEntry[];
  onAdd: (q: BankEntry) => void;
  disabled: boolean;
};

export function QuestionSelector(props: SelectorProps) {
  const [subject, setSubject] = useState<Subject | null>(null);
  return (
    <section className="question-results">
      <div className="panel paper-subject-picker" role="group" aria-label="选择学科">
        <h2>选择学科</h2>
        {(['MATH', 'PHYSICS'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={subject === value ? 'btn primary' : 'btn'}
            aria-pressed={subject === value}
            onClick={() => setSubject(value)}
          >
            {value === 'MATH' ? '数学' : '物理'}
          </button>
        ))}
      </div>
      {subject && <SubjectQuestions key={subject} subject={subject} {...props} />}
    </section>
  );
}

function SubjectQuestions({
  subject,
  selected,
  onAdd,
  disabled,
}: SelectorProps & { subject: Subject }) {
  const [filter, setFilter] = useState(initial),
    [keyword, setKeyword] = useState(''),
    [preview, setPreview] = useState('');
  const units = useResource(
    useCallback(
      (signal: AbortSignal) =>
        request<BankUnit[]>('/api/v1', `/teacher/question-bank/categories?subject=${subject}`, {
          signal,
        }),
      [subject],
    ),
  );
  const results = useResource(
    useCallback(
      (signal: AbortSignal) =>
        request<BankPage>('/api/v1', '/teacher/question-bank/search', {
          method: 'POST',
          body: { subject, ...filter },
          signal,
        }),
      [subject, filter],
    ),
  );
  const change = (patch: Partial<typeof initial>) =>
    setFilter((f) => ({ ...f, ...patch, page: 1 }));
  const groups = groupBankUnits(subject, units.data ?? []);
  const activeUnit = units.data?.find((unit) => unit.id === filter.unitId);
  const pages = Math.max(1, Math.ceil((results.data?.total ?? 0) / filter.pageSize));
  return (
    <>
      <div className="panel search-filter">
        <div className="paper-toolbar">
          <h2>筛选题目</h2>
          <button
            className="task-text-link"
            type="button"
            onClick={() => {
              setFilter(initial);
              setKeyword('');
              setPreview('');
            }}
          >
            重置筛选
          </button>
        </div>
        <div className="paper-filter-row paper-knowledge-filter">
          <label>
            知识单元
            <select
              value={filter.unitId}
              disabled={!groups.length}
              onChange={(e) => change({ unitId: e.target.value, knowledgeId: '' })}
            >
              <option value="">全部单元</option>
              {groups.map((group) => (
                <optgroup key={group.title} label={group.title}>
                  {group.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            知识点
            <select
              value={filter.knowledgeId}
              disabled={!activeUnit?.points.length}
              onChange={(e) => change({ knowledgeId: e.target.value })}
            >
              <option value="">{activeUnit ? '全部知识点' : '请先选择知识单元'}</option>
              {activeUnit?.points.map((point) => (
                <option key={point.id} value={point.id}>
                  {point.title}（{point.id}）
                </option>
              ))}
            </select>
          </label>
        </div>
        {units.loading && <p className="field-hint">正在读取知识点目录…</p>}
        {units.error && (
          <p role="alert">
            {units.error}
            <button className="btn" onClick={units.retry}>
              重试知识点目录
            </button>
          </p>
        )}
        <div className="paper-filter-row">
          <label>
            题型
            <select value={filter.type} onChange={(e) => change({ type: e.target.value })}>
              <option value="">全部题型</option>
              {Object.entries(questionTypeLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            难度
            <select
              value={filter.difficulty}
              onChange={(e) => change({ difficulty: e.target.value })}
            >
              <option value="">全部难度</option>
              {Object.entries(difficultyLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <form
          className="paper-search-form"
          onSubmit={(e) => {
            e.preventDefault();
            change({ keyword });
          }}
        >
          <label className="field">
            题号 / 题名 / 题干
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="输入关键词搜索"
              maxLength={120}
            />
          </label>
          <button className="btn primary" type="submit">
            搜索题目
          </button>
        </form>
      </div>
      <section className="question-results" aria-label="题库检索结果" aria-busy={results.loading}>
        {results.loading ? (
          <div className="panel" role="status">
            正在检索题库…
          </div>
        ) : results.error ? (
          <div className="panel" role="alert">
            {results.error}
            <button className="btn" onClick={results.retry}>
              重试题目
            </button>
          </div>
        ) : (
          <>
            <p className="paper-result-count" role="status">
              共 {results.data?.total ?? 0} 道题 · 第 {filter.page} / {pages} 页
            </p>
            {results.data?.items.length === 0 && (
              <div className="panel">暂无符合条件的题目，请调整知识点或筛选条件。</div>
            )}
            {results.data?.items.map((q) => {
              const added = selected.some((s) => s.versionId === q.versionId);
              return (
                <article className="panel question-search-card" key={q.versionId}>
                  <div className="paper-meta">
                    <span>
                      {q.question.id} · 第{q.question.version}版
                    </span>
                    <span>
                      {questionTypeLabels[q.question.type]} ·{' '}
                      {difficultyLabels[q.question.difficulty]}
                    </span>
                  </div>
                  <h3>{q.question.title}</h3>
                  <div className="question-excerpt">
                    <MathText>{q.question.stem}</MathText>
                  </div>
                  <p className="task-row-meta">{q.question.knowledgeIds.join(' · ')}</p>
                  <div className="paper-actions">
                    <button
                      className="btn"
                      aria-expanded={preview === q.versionId}
                      onClick={() => setPreview(preview === q.versionId ? '' : q.versionId)}
                    >
                      {preview === q.versionId ? '收起预览' : '预览题目与解析'}
                    </button>
                    <button
                      className="btn primary"
                      disabled={disabled || added || selected.length >= 100}
                      onClick={() => onAdd(q)}
                    >
                      {added ? '✓ 已加入试题篮' : '＋ 加入试题篮'}
                    </button>
                  </div>
                  {preview === q.versionId && (
                    <div className="question-expanded">
                      <QuestionContent question={q.question} />
                      <QuestionStructure question={q.question} />
                      <h4>参考答案</h4>
                      <MathText>{q.reference.answerText}</MathText>
                      <h4>解析</h4>
                      <MathText>{q.reference.explanation}</MathText>
                    </div>
                  )}
                </article>
              );
            })}
            <nav className="paper-pagination" aria-label="题库分页">
              <button
                className="btn"
                disabled={filter.page <= 1}
                onClick={() => setFilter((f) => ({ ...f, page: f.page - 1 }))}
              >
                上一页
              </button>
              <span>
                {filter.page} / {pages}
              </span>
              <button
                className="btn"
                disabled={filter.page >= pages}
                onClick={() => setFilter((f) => ({ ...f, page: f.page + 1 }))}
              >
                下一页
              </button>
              <label>
                每页
                <select
                  value={filter.pageSize}
                  onChange={(e) => change({ pageSize: Number(e.target.value) })}
                >
                  <option value={10}>10题</option>
                  <option value={20}>20题</option>
                  <option value={30}>30题</option>
                </select>
              </label>
            </nav>
          </>
        )}
      </section>
    </>
  );
}
