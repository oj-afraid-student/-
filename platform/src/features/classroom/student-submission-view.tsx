'use client';
import Link from 'next/link';
import { useCallback } from 'react';
import { useResource } from '@/shared/api/use-resource';
import { request } from '@/shared/api/client';
import { PageHead, MathText, LoadingState, ErrorState } from '@/shared/ui/common';
import { QuestionContent, QuestionStructure } from '@/features/practice/question-renderer';
import { AnswerReview } from '@/features/practice/result-view';
import type { ClassroomStudentSubmission } from '@/shared/contracts/classroom';
import { AnswerReviewForm } from './answer-review-form';
const verdict = { CORRECT: '正确', INCORRECT: '错误', PENDING_REVIEW: '待复核' };
export function StudentSubmissionView({
  classId,
  taskId,
  studentId,
}: {
  classId: string;
  taskId: string;
  studentId: string;
}) {
  const state = useResource(
    useCallback(
      (signal: AbortSignal) =>
        request<ClassroomStudentSubmission>(
          '/api/v1',
          `/teacher/classrooms/${classId}/tasks/${taskId}/students/${studentId}`,
          { signal },
        ),
      [classId, taskId, studentId],
    ),
  );
  return (
    <div className="task-editor student-submission">
      <div className="paper-toolbar">
        <Link className="btn" href={`/teacher/classes/${classId}/tasks/${taskId}`}>
          ← 返回任务学情
        </Link>
        <Link className="btn" href={`/teacher/classes/${classId}`}>
          返回班级
        </Link>
      </div>
      {state.loading ? (
        <LoadingState text="正在读取学生已提交的作答…" />
      ) : state.error ? (
        <ErrorState message={state.error} retry={state.retry} />
      ) : (
        state.data && (
          <>
            <PageHead
              title={`${state.data.student.username} 的作答`}
              description={`${state.data.classroomName} · ${state.data.taskTitle} · 提交于 ${new Date(state.data.result.submittedAt).toLocaleString('zh-CN', { hour12: false })}`}
            />
            <section className="panel">
              <strong>
                {state.data.result.score === null
                  ? '待复核，尚无最终总分'
                  : `得分 ${state.data.result.score} / ${state.data.result.maxScore}`}
              </strong>
              <p>
                共{state.data.result.totalCount}题 · 已判{state.data.result.gradedCount}题 · 正确
                {state.data.result.correctCount}题 · 待复核{state.data.result.pendingCount}题
              </p>
              <p className="muted">显示该学生已提交的原始内容，题序和题目版本以任务发布时为准。</p>
            </section>
            {state.data.result.items.map((item, i) => (
              <article className="panel" key={item.practiceItemId}>
                <div className="paper-meta">
                  <h2>第 {i + 1} 题</h2>
                  <strong
                    className={`tag ${item.evaluation.status === 'CORRECT' ? 'green' : item.evaluation.status === 'INCORRECT' ? 'red' : 'amber'}`}
                  >
                    {verdict[item.evaluation.status]}
                  </strong>
                </div>
                <QuestionContent question={item.question} />
                <QuestionStructure question={item.question} />
                <section className="student-answer-content" aria-label={`第${i + 1}题学生作答`}>
                  <h3>学生作答</h3>
                  <AnswerReview question={item.question} answer={item.answer} />
                </section>
                <details className="student-answer-reference">
                  <summary>查看参考答案与解析</summary>
                  <h3>参考答案</h3>
                  <MathText>{item.reference.answerText}</MathText>
                  <h3>解析</h3>
                  <MathText>{item.reference.explanation}</MathText>
                </details>
                <AnswerReviewForm
                  key={`${item.practiceItemId}:${item.review?.revision ?? 0}`}
                  item={item}
                  endpoint={`/teacher/classrooms/${classId}/tasks/${taskId}/students/${studentId}/review`}
                  onSaved={state.retry}
                />
              </article>
            ))}
          </>
        )
      )}
    </div>
  );
}
