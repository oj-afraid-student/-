'use client';

import Link from 'next/link';
import { useCallback } from 'react';
import { ProgressDetails } from '@/features/progress/progress-view';
import { classroomApi } from '@/shared/api/classroom-api';
import { useResource } from '@/shared/api/use-resource';
import { ErrorState, LoadingState, PageHead } from '@/shared/ui/common';

export function MemberProgressView({ id, studentId }: { id: string; studentId: string }) {
  const loader = useCallback(
    (signal: AbortSignal) => classroomApi.memberProgress(id, studentId, signal),
    [id, studentId],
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
      />
      {loading ? (
        <LoadingState text="正在读取个人画像…" />
      ) : error ? (
        <ErrorState message={error} retry={retry} />
      ) : (
        data && <ProgressDetails profile={data.progress} studentActions={false} />
      )}
    </>
  );
}
