'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { classroomApi } from '@/shared/api/classroom-api';
import { useResource } from '@/shared/api/use-resource';
import type { TaskStudentStatus } from '@/shared/contracts/classroom';
import { ErrorState, LoadingState, PageHead } from '@/shared/ui/common';
import { dateLabel } from './classroom-views';

const statusLabels: Record<TaskStudentStatus['status'], { text: string; tone: string }> = {
  GRADED: { text: '已评分', tone: 'green' },
  PENDING_REVIEW: { text: '待复核', tone: 'amber' },
  NOT_SUBMITTED: { text: '未提交', tone: 'classroom-neutral' },
};
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const score = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

export function TaskReportView({ id, taskId }: { id: string; taskId: string }) {
  const loader = useCallback(
    (signal: AbortSignal) => classroomApi.taskReport(id, taskId, signal),
    [id, taskId],
  );
  const { data, loading, error, retry } = useResource(loader);
  const stats = data && [
    { label: '应交', value: `${data.counts.expected} 人` },
    { label: '已提交', value: `${data.counts.submitted} 人` },
    { label: '未提交', value: `${data.counts.missing} 人` },
    { label: '待复核', value: `${data.counts.pending} 人` },
    { label: '已评分', value: `${data.counts.scored} 人` },
    {
      label: '平均得分',
      value:
        data.counts.averageScore === null ? '—' : `${score.format(data.counts.averageScore)} 分`,
    },
  ];

  return (
    <>
      <Link className="btn classroom-return-button" href={`/teacher/classes/${id}`}>
        ← 返回班级
      </Link>
      <PageHead
        eyebrow="任务学情"
        title={data?.task.title ?? '任务统计'}
        description={
          data
            ? `${data.classroom.name} · ${data.questionCount} 道题 · 发布于 ${dateLabel(data.task.publishedAt)}`
            : '查看提交进度与知识点正确率。'
        }
      />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} retry={retry} />
      ) : (
        data &&
        stats && (
          <div className="classroom-stack">
            <dl className="classroom-stats" aria-label="完成进度">
              {stats.map(({ label, value }) => (
                <div className="panel" key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <section className="panel">
              <h2>学生完成情况</h2>
              <p className="muted">名单以任务发布时为准。平均分按已完成评分的作答计算。</p>
              {data.students.length ? (
                <div className="classroom-table-wrap">
                  <table className="classroom-table">
                    <thead>
                      <tr>
                        <th scope="col">用户名</th>
                        <th scope="col">状态</th>
                        <th scope="col">得分</th>
                        <th scope="col">提交日期</th>
                        <th scope="col">作答详情</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.students.map((student) => {
                        const status = statusLabels[student.status];
                        return (
                          <tr key={student.studentId}>
                            <th scope="row">{student.username}</th>
                            <td>
                              <span className={`tag ${status.tone}`}>{status.text}</span>
                            </td>
                            <td>{student.score === null ? '—' : `${student.score} 分`}</td>
                            <td>{student.submittedAt ? dateLabel(student.submittedAt) : '—'}</td>
                            <td>
                              {student.status === 'NOT_SUBMITTED' ? (
                                <button className="btn small" disabled title="学生提交后即可查看">
                                  尚未提交
                                </button>
                              ) : (
                                <Link
                                  className="btn small"
                                  aria-label={`查看 ${student.username} 的作答`}
                                  href={`/teacher/classes/${id}/tasks/${taskId}/students/${student.studentId}`}
                                >
                                  查看作答
                                </Link>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">发布时班级内没有学生。</p>
              )}
            </section>
            <section className="panel">
              <h2>知识点作答情况</h2>
              <p className="muted">每个知识点按已判定正误的作答计算正确率。</p>
              {data.knowledgePoints.length ? (
                <div className="classroom-table-wrap">
                  <table className="classroom-table">
                    <thead>
                      <tr>
                        <th scope="col">知识点</th>
                        <th scope="col">答对 / 已判定</th>
                        <th scope="col">正确率</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.knowledgePoints.map((point) => (
                        <tr key={point.id}>
                          <th scope="row">{point.title}</th>
                          <td>
                            {point.correctCount} / {point.gradedCount}
                          </td>
                          <td>
                            {point.accuracy === null ? (
                              <span className="muted">暂无判定</span>
                            ) : (
                              <div className="classroom-accuracy">
                                <progress
                                  aria-label={`${point.title}正确率`}
                                  value={point.accuracy}
                                  max={1}
                                />
                                <strong>{percent.format(point.accuracy)}</strong>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">本任务中的题目还没有关联知识点。</p>
              )}
            </section>
          </div>
        )
      )}
    </>
  );
}
