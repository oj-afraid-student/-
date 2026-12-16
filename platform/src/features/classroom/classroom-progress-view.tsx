'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { classroomApi } from '@/shared/api/classroom-api';
import { useResource } from '@/shared/api/use-resource';
import type { Subject } from '@/shared/contracts';
import type { ClassroomProgress } from '@/shared/contracts/classroom';
import { EmptyState, ErrorState, LoadingState, PageHead } from '@/shared/ui/common';

const subjects = [
  ['MATH', '数学'],
  ['PHYSICS', '物理'],
] as const;
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const accuracy = (value: number | null) => (value === null ? '—' : percent.format(value));

export function ClassroomProgressView({ id, subject }: { id: string; subject: Subject }) {
  const loader = useCallback(
    (signal: AbortSignal) => classroomApi.classroomProgress(id, subject, signal),
    [id, subject],
  );
  const { data, loading, error, retry } = useResource(loader);

  return (
    <>
      <Link className="classroom-back" href={`/teacher/classes/${encodeURIComponent(id)}`}>
        ← 返回班级
      </Link>
      <PageHead
        eyebrow={data?.classroomName}
        title="班级整体画像"
        description="汇总本班当前成员在所选学科的累计作答，包含自主练习和任务作答。"
        actions={
          <nav className="actions" aria-label="画像学科">
            {subjects.map(([value, label]) => (
              <Link
                key={value}
                href={`?subject=${value}`}
                className={`btn small${subject === value ? ' primary' : ''}`}
                aria-current={subject === value ? 'page' : undefined}
                scroll={false}
              >
                {label}
              </Link>
            ))}
          </nav>
        }
      />
      {loading ? (
        <LoadingState text="正在读取班级画像…" />
      ) : error ? (
        <ErrorState message={error} retry={retry} />
      ) : (
        data && <ClassroomOverview profile={data} />
      )}
    </>
  );
}

function ClassroomOverview({ profile }: { profile: ClassroomProgress }) {
  const [unit, setUnit] = useState('');
  const { memberCount, participatingCount, submissionCount, overall, points, weakPoints } = profile;
  const weakIds = new Set(weakPoints.map(({ id }) => id));
  const units = new Map(points.map(({ unitId, unitTitle }) => [unitId, unitTitle]));
  const visible = points
    .filter(({ unitId }) => !unit || (unitId ?? 'historical') === unit)
    .sort((a, b) => Number(b.attemptCount > 0) - Number(a.attemptCount > 0));

  return (
    <>
      <section className="result-stats" aria-label="班级练习概览">
        <div className="panel">
          <span>已提交学生 / 班级人数</span>
          <strong>
            {participatingCount} / {memberCount}
          </strong>
        </div>
        <div className="panel">
          <span>练习提交总数</span>
          <strong>{submissionCount}</strong>
        </div>
        <div className="panel">
          <span>累计作答题次</span>
          <strong>{overall.attemptCount}</strong>
          <span>已判定 {overall.gradedCount} 次</span>
        </div>
        <div className="panel">
          <span>班级正确率</span>
          <strong>{accuracy(overall.accuracy)}</strong>
          <span>答对题次 ÷ 已判定题次</span>
        </div>
      </section>
      {submissionCount === 0 ? (
        <EmptyState title={memberCount ? '本学科暂无提交记录' : '班级暂无学生'}>
          <p>
            {memberCount
              ? '班级成员提交练习后，这里会显示班级统计。'
              : '学生加入班级并提交练习后，这里会显示班级统计。'}
          </p>
        </EmptyState>
      ) : points.length === 0 ? (
        <EmptyState title="暂无知识点统计" />
      ) : (
        <div className="classroom-stack">
          <ClassroomWeakPoints profile={profile} />
          <section className="panel" aria-labelledby="classroom-knowledge-title">
            <div className="section-head">
              <h2 id="classroom-knowledge-title">知识点作答情况</h2>
              <label className="field">
                知识单元
                <select value={unit} onChange={(event) => setUnit(event.target.value)}>
                  <option value="">全部单元</option>
                  {Array.from(units, ([id, title]) => (
                    <option key={id ?? 'historical'} value={id ?? 'historical'}>
                      {title ?? '历史知识标签'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div
              className="classroom-table-wrap"
              tabIndex={0}
              role="region"
              aria-label="班级知识点统计表"
            >
              <table className="classroom-table">
                <thead>
                  <tr>
                    <th scope="col">知识点</th>
                    <th scope="col">作答人数</th>
                    <th scope="col">作答题次</th>
                    <th scope="col">已判定</th>
                    <th scope="col">答对</th>
                    <th scope="col">正确率</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((point) => (
                    <tr key={point.id}>
                      <th scope="row">
                        {point.title}{' '}
                        {weakIds.has(point.id) && <span className="tag amber">优先复习</span>}
                      </th>
                      <td>{point.studentCount}</td>
                      <td>{point.attemptCount}</td>
                      <td>{point.gradedCount}</td>
                      <td>{point.correctCount}</td>
                      <td>{accuracy(point.accuracy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function ClassroomWeakPoints({ profile }: { profile: ClassroomProgress }) {
  const { weakPoints, weakPointCriteria, eligiblePointCount } = profile;
  const { minimumGradedCount, minimumGradedStudents, accuracyBelow } = weakPointCriteria;

  return (
    <section className="panel" aria-labelledby="classroom-weak-points-title">
      <h2 id="classroom-weak-points-title">薄弱知识点</h2>
      <p className="field-hint">
        至少有 {minimumGradedStudents} 名学生的作答已判定、累计至少 {minimumGradedCount} 次判定，
        且正确率低于 {percent.format(accuracyBelow)} 的知识点，按正确率从低到高列出。
      </p>
      {weakPoints.length ? (
        <>
          <ul className="profile-points">
            {weakPoints.slice(0, 5).map((point) => (
              <li key={point.id} className="panel profile-point">
                <div className="profile-point-heading">
                  <h3>{point.title}</h3>
                  <span className="tag amber">{accuracy(point.accuracy)}</span>
                </div>
                <p className="muted small">{point.unitTitle ?? '历史知识标签'}</p>
                <p className="small">
                  {point.gradedStudentCount} 人已判定 · {point.correctCount} / {point.gradedCount}{' '}
                  次答对
                </p>
              </li>
            ))}
          </ul>
          {weakPoints.length > 5 && (
            <p className="field-hint">
              共 {weakPoints.length} 个，其他项目见下方「优先复习」标记。
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          {eligiblePointCount
            ? '当前样本达标的知识点暂无低于参考线。'
            : '当前判定样本不足，暂无法判断班级薄弱知识点。'}
        </p>
      )}
    </section>
  );
}
