'use client';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useResource } from '@/shared/api/use-resource';
import { request, errorMessage } from '@/shared/api/client';
import { PageHead } from '@/shared/ui/common';
import type { StudentClassroomTask } from '@/shared/contracts/classroom';
import { subjectPath } from '@/shared/subjects';
export function StudentTasks() {
  const router = useRouter();
  const tasks = useResource(
    useCallback(
      (signal: AbortSignal) => request<StudentClassroomTask[]>('/api/v1', '/me/tasks', { signal }),
      [],
    ),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function start({ id, subject }: StudentClassroomTask) {
    setBusy(true);
    setError('');
    try {
      const p = await request<{ id: string }>('/api/v1', `/me/tasks/${id}/start`, {
        method: 'POST',
        body: {},
      });
      router.push(subjectPath(subject, `/practice/${p.id}`));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead title="班级任务" description="完成教师发布的练习，提交后可回看结果。" />
      <Link className="btn" href="/classrooms">
        我的班级
      </Link>
      {tasks.loading && <p>正在读取任务…</p>}
      {(tasks.error || error) && (
        <p role="alert">
          {error || tasks.error}
          <button className="btn" onClick={tasks.retry}>
            重试
          </button>
        </p>
      )}
      {tasks.data?.length === 0 && <p>暂无已发布给你的任务。</p>}
      {tasks.data?.map((t) => (
        <section className="panel" key={t.id}>
          <h2>{t.title}</h2>
          <p>{t.classroomName}</p>
          {t.submissionId ? (
            <Link className="btn" href={subjectPath(t.subject, `/results/${t.submissionId}`)}>
              已提交 · 回看结果
            </Link>
          ) : (
            <button className="btn primary" disabled={busy} onClick={() => void start(t)}>
              {t.practiceId ? '继续作答' : '开始作答'}
            </button>
          )}
        </section>
      ))}
    </>
  );
}
