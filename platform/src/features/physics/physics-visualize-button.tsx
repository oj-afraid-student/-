'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { problemSchema, type StudyProblem } from '@/shared/study-contract';

export function PhysicsVisualizeButton({
  problem,
  hint,
  progress = '',
  question = 0,
  photo,
  rememberStudy,
}: {
  problem: StudyProblem;
  hint: string;
  progress?: string;
  question?: number;
  photo?: string;
  rememberStudy?: () => string | undefined;
}) {
  const router = useRouter();
  const [error, setError] = useState('');

  return (
    <>
      <button
        className="btn"
        type="button"
        onClick={() => {
          try {
            const checked = problemSchema.parse(problem);
            const id = crypto.randomUUID();
            sessionStorage.setItem(
              'physics-transfer:' + id,
              JSON.stringify({
                problem: checked,
                hint,
                progress,
                question,
                photo,
                returnId: rememberStudy?.(),
              }),
            );
            router.push('/physics/geometry?task=' + id);
          } catch {
            setError('无法保存当前物理题目，请允许浏览器会话存储后重试。');
          }
        }}
      >
        AI 仿真可视化 · 前往物理实验室
      </button>
      <p className="field-hint">
        需要动态受力、碰撞与动量过程辅助理解时打开，不影响继续文字作答。
      </p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
