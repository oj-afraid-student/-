'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { photoSchema, problemSchema } from '@/shared/study-contract';
import { PhysicsLabStudio } from './physics-lab-studio';

const transferSchema = z.object({
  problem: problemSchema,
  photo: photoSchema.optional(),
  hint: z.string().max(10000),
  progress: z.string().max(16000),
  question: z.number().int().nonnegative(),
  returnId: z.uuid().optional(),
});

export function PhysicsLabEntry({ task, example }: { task?: string; example?: string }) {
  const [value, setValue] = useState<z.infer<typeof transferSchema> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!task) return;
    const timer = setTimeout(() => {
      try {
        const parsed = transferSchema.parse(
          JSON.parse(sessionStorage.getItem('physics-transfer:' + task) || 'null'),
        );
        setValue(parsed);
      } catch {
        setError('当前物理题目已失效，请返回物理拍照学题重新进入实验室。');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [task]);

  if (!task) return <PhysicsLabStudio example={example} />;
  if (error) {
    return (
      <div className="panel">
        <p role="alert">{error}</p>
        <Link href="/physics/study">返回物理拍照学题</Link>
      </div>
    );
  }
  if (!value) return <p role="status">正在载入当前物理题目…</p>;

  return (
    <PhysicsLabStudio
      initialProblem={value.problem}
      initialPhoto={value.photo}
      studyContext={value}
    />
  );
}
