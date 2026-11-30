'use client';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { request } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import { PaperSheet } from './paper-preview';
import type { TaskPaper } from '@/shared/contracts/paper';
export function TaskPaperView({ classId, taskId }: { classId: string; taskId: string }) {
  const [edition, setEdition] = useState<'student' | 'analysis'>('student');
  const paper = useResource(
    useCallback(
      (signal: AbortSignal) =>
        request<TaskPaper>(
          '/api/v1',
          `/teacher/classrooms/${classId}/tasks/${taskId}/paper/${edition}`,
          { signal },
        ),
      [classId, taskId, edition],
    ),
  );
  const currentPaper = paper.data?.edition === edition ? paper.data : null;
  return (
    <div className="task-editor">
      <div className="paper-toolbar">
        <Link className="btn" href={`/teacher/classes/${classId}/prepare`}>
          返回组卷中心
        </Link>
        <div role="tablist" aria-label="试卷版本">
          <button
            className="btn"
            role="tab"
            aria-selected={edition === 'student'}
            onClick={() => setEdition('student')}
          >
            学生版
          </button>
          <button
            className="btn"
            role="tab"
            aria-selected={edition === 'analysis'}
            onClick={() => setEdition('analysis')}
          >
            解析版
          </button>
        </div>
        <button className="btn primary" disabled={!currentPaper} onClick={() => window.print()}>
          打印 / 另存为PDF
        </button>
      </div>
      {paper.loading && <p>正在读取固定版本试卷…</p>}
      {paper.error && (
        <p role="alert">
          {paper.error}
          <button className="btn" onClick={paper.retry}>
            重试
          </button>
        </p>
      )}
      {currentPaper && (
        <>
          <p className="task-row-meta">
            {currentPaper.publishedAt
              ? '已发布 · 按发布时的题序和版本保留'
              : '草稿预览 · 尚未下发给学生'}
          </p>
          <PaperSheet paper={currentPaper} />
        </>
      )}
    </div>
  );
}
