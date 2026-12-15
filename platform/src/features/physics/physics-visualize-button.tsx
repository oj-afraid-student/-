'use client';
import { useRouter } from 'next/navigation';

export function PhysicsVisualizeButton({
  rememberStudy,
}: {
  rememberStudy: () => string | undefined;
}) {
  const router = useRouter();
  return (
    <>
      <button
        className="btn"
        type="button"
        onClick={() => {
          const id = rememberStudy();
          if (id) router.push('/physics/geometry?task=' + id);
        }}
      >
        AI 仿真可视化 · 前往物理实验室
      </button>
      <p className="field-hint">生成时可以返回原题继续作答，完成后会在原题上方提示。</p>
    </>
  );
}
