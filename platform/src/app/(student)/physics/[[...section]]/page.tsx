import { notFound, redirect } from 'next/navigation';
import { HistoryView } from '@/features/history/history-view';
import { KnowledgeView, LearningList } from '@/features/learning/learning-view';
import { PracticeBuilder } from '@/features/practice/practice-builder';
import { PracticeView } from '@/features/practice/practice-view';
import { ResultView } from '@/features/practice/result-view';
import { ProgressView } from '@/features/progress/progress-view';
import { EmptyState, PageHead } from '@/shared/ui/common';

const pending = new Map([
  ['study', '拍照学题'],
  ['knowledge-map', '知识图谱'],
  ['geometry', '物理实验室'],
]);

export default async function PhysicsPage({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{ unit?: string | string[] }>;
}) {
  const { section = [] } = await params;
  const [area, id] = section;
  if (section.length === 0) redirect('/physics/learn');
  if (section.length > 2) notFound();
  if (area === 'learn') {
    return id ? <KnowledgeView id={id} subject="PHYSICS" /> : <LearningList subject="PHYSICS" />;
  }
  if (area === 'practice' && id === 'new') {
    const { unit } = await searchParams;
    return <PracticeBuilder initialUnit={typeof unit === 'string' ? unit : ''} subject="PHYSICS" />;
  }
  if (area === 'practice' && id) return <PracticeView id={id} subject="PHYSICS" />;
  if (area === 'results' && id) return <ResultView id={id} subject="PHYSICS" />;
  if (id) notFound();
  if (area === 'history') return <HistoryView subject="PHYSICS" />;
  if (area === 'progress') return <ProgressView subject="PHYSICS" />;
  const title = pending.get(area);
  if (!title) notFound();
  return (
    <>
      <PageHead title={title} description="高中物理 · 动量及其守恒定律" />
      <EmptyState title="待加入">目前可在知识学习和自主练习中学习动量专题。</EmptyState>
    </>
  );
}
