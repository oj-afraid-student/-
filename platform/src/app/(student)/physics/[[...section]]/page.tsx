import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { graphQuery } from '@/features/knowledge-map/graph-query';
import { KnowledgeMap } from '@/features/knowledge-map/knowledge-map';
import { StudyWorkbench } from '@/features/study/workbench';
import '@/features/knowledge-map/knowledge-map.css';
import { HistoryView } from '@/features/history/history-view';
import { KnowledgeView, LearningList } from '@/features/learning/learning-view';
import { PracticeBuilder } from '@/features/practice/practice-builder';
import { PracticeView } from '@/features/practice/practice-view';
import { ResultView } from '@/features/practice/result-view';
import { ProgressView } from '@/features/progress/progress-view';
import { PhysicsLabEntry } from '@/features/physics/physics-lab-entry';

export default async function PhysicsPage({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
  if (area === 'knowledge-map') {
    return <KnowledgeMap subject="PHYSICS" initialQuery={graphQuery(await searchParams)} />;
  }
  if (area === 'study') {
    return (
      <Suspense>
        <StudyWorkbench subject="PHYSICS" />
      </Suspense>
    );
  }
  if (area !== 'geometry') notFound();
  const query = await searchParams;
  const task = typeof query.task === 'string' ? query.task : undefined;
  const example = typeof query.example === 'string' ? query.example : undefined;
  return <PhysicsLabEntry key={task ?? example ?? 'physics-studio'} task={task} example={example} />;
}
