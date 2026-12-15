'use client';

import { useSession } from '@/features/auth/session';
import { studyLabInput } from '@/features/study/study-return';
import Link from 'next/link';
import { PhysicsLabStudio } from './physics-lab-studio';

export function PhysicsLabEntry({ task, example }: { task?: string; example?: string }) {
  const { user } = useSession();
  const input = task ? studyLabInput(user?.id, task, 'PHYSICS') : undefined;
  if (input)
    return (
      <PhysicsLabStudio
        initialProblem={input.problem}
        initialPhoto={input.photo}
        studyContext={input.studyContext}
      />
    );
  if (!task) return <PhysicsLabStudio example={example} />;
  return (
    <div className="panel">
      <p role="alert">当前物理题目已失效，请返回物理拍照学题重新进入实验室。</p>
      <Link href="/physics/study">返回物理拍照学题</Link>
    </div>
  );
}
