'use client';
import { useEffect, useState } from 'react';
import { useSession } from '@/features/auth/session';
import { studyLabInput } from '@/features/study/study-return';
import Link from 'next/link';
import { z } from 'zod';
import { photoSchema, problemSchema } from '@/shared/study-contract';
import { LabStudio } from './lab-studio';
import { isSpatialStudyProblem } from './spatial-study';
const transferSchema = z.object({
  problem: problemSchema,
  photo: photoSchema.optional(),
  hint: z.string().max(10000),
  progress: z.string().max(16000),
  question: z.number().int().nonnegative(),
  catalogGeometry: z.boolean().optional(),
  returnId: z.uuid().optional(),
});
export function GeometryLabEntry({ task, example }: { task?: string; example?: string }) {
  const { user } = useSession();
  const input = task ? studyLabInput(user?.id, task, 'MATH') : undefined;
  const [value, setValue] = useState<z.infer<typeof transferSchema> | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    if (!task || studyLabInput(user?.id, task, 'MATH')) return;
    const timer = setTimeout(() => {
      try {
        const p = transferSchema.parse(
          JSON.parse(sessionStorage.getItem('geometry-transfer:' + task) || 'null'),
        );
        if (p.catalogGeometry || isSpatialStudyProblem(p.problem)) {
          setValue(p);
        } else {
          setError('几何实验室支持立体几何题目。请返回原题继续学习。');
        }
      } catch {
        setError('当前题目已失效，请返回拍照学题重新进入实验室。');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [task, user?.id]);
  if (input)
    return (
      <LabStudio
        initialProblem={input.problem}
        initialPhoto={input.photo}
        studyContext={input.studyContext}
      />
    );

  if (!task) return <LabStudio example={example} />;
  if (error)
    return (
      <div className="panel">
        <p role="alert">{error}</p>
        <Link href="/study">返回拍照学题</Link>
      </div>
    );
  if (!value) return <p role="status">正在载入当前题目…</p>;
  return (
    <LabStudio initialProblem={value.problem} initialPhoto={value.photo} studyContext={value} />
  );
}
