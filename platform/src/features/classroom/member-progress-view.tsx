'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { ProgressDetails } from '@/features/progress/progress-view';
import { classroomApi } from '@/shared/api/classroom-api';
import { useResource } from '@/shared/api/use-resource';
import type { Subject } from '@/shared/contracts';
import { ErrorState, LoadingState, PageHead } from '@/shared/ui/common';

const subjects = [
  ['MATH', '数学'],
  ['PHYSICS', '物理'],
] as const;

export function MemberProgressView({
  id,
  studentId,
  subject,
}: {
  id: string;
  studentId: string;
  subject: Subject;
}) {
  const loader = useCallback(
    (signal: AbortSignal) => classroomApi.memberProgress(id, studentId, subject, signal),
    [id, studentId, subject],
  );
  const { data, loading, error, retry } = useResource(loader);
  return (
    <>
      <Link
        className="classroom-back"
        href={`/teacher/classes/${encodeURIComponent(id)}#classroom-members`}
      >
        ← 返回班级成员
      </Link>
      <PageHead
        eyebrow="个人画像"
        title={data ? `${data.student.username} 的学习画像` : '学生学习画像'}
        description={
          data ? `${data.classroomName} · 个人累计作答与知识点统计` : '查看该学生的练习表现。'
        }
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
        <LoadingState text="正在读取个人画像…" />
      ) : error ? (
        <ErrorState message={error} retry={retry} />
      ) : (
        data && <ProgressDetails profile={data.progress} studentActions={false} subject={subject} />
      )}
    </>
  );
}
