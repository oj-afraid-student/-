import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { Suspense } from 'react';
import { graphQuery } from '@/features/knowledge-map/graph-query';
import { KnowledgeMap } from '@/features/knowledge-map/knowledge-map';
import { StudyWorkbench } from '@/features/study/workbench';
import '@/features/knowledge-map/knowledge-map.css';
import { HistoryView } from '@/features/history/history-view';
import { KnowledgeView, LearningList } from '@/features/learning/learning-view';
import { CandidateReview } from '@/features/practice/candidate-review';
import { PracticeBuilder } from '@/features/practice/practice-builder';
import { PracticeView } from '@/features/practice/practice-view';
import { ResultView } from '@/features/practice/result-view';
import { ProgressView } from '@/features/progress/progress-view';
import { PhysicsLabEntry } from '@/features/physics/physics-lab-entry';
import { TopicSelection } from '@/features/learning/math-topic-selection';
import {
  findPhysicsTopic,
  MOMENTUM_TOPIC,
  PHYSICS_TOPIC_PARAM,
  physicsTopicForCode,
  physicsTopicHref,
  physicsTopics,
} from '@/shared/physics-topics';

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
    if (id) return <KnowledgeView id={id} subject="PHYSICS" />;
    const topic = findPhysicsTopic((await searchParams)[PHYSICS_TOPIC_PARAM]);
    return topic ? (
      <LearningList subject="PHYSICS" physicsTopic={topic} />
    ) : (
      <PhysicsTopicSelection path="/physics/learn" />
    );
  }
  if (area === 'practice' && (id === 'upload' || id === 'edit'))
    return <CandidateReview mode={id} initialSubject="PHYSICS" />;
  if (area === 'practice' && id === 'new') {
    const query = await searchParams;
    const topic = findPhysicsTopic(query[PHYSICS_TOPIC_PARAM]);
    return (
      <PracticeBuilder
        subject="PHYSICS"
        initialUnit={typeof query.unit === 'string' ? query.unit : ''}
        initialPhysicsTopic={topic?.id}
        initialQuestion={typeof query.question === 'string' ? query.question : ''}
      />
    );
  }
  if (area === 'practice' && id) return <PracticeView id={id} subject="PHYSICS" />;
  if (area === 'results' && id) return <ResultView id={id} subject="PHYSICS" />;
  if (area === 'question-bank') {
    if (id) {
      if (!/^PHY-[A-Z]{3}-\d{3}$/.test(id) || !physicsTopicForCode(id)) notFound();
      redirect('/physics/practice/new?question=' + id);
    }
    const query = await searchParams;
    const topic = findPhysicsTopic(query[PHYSICS_TOPIC_PARAM]);
    if (!topic) redirect('/physics/practice/new');
    const unit =
      typeof query.focus === 'string' &&
      topic.unitIds.find(
        (unitId) => query.focus === unitId || String(query.focus).startsWith(unitId + '-'),
      );
    redirect(physicsTopicHref('/physics/practice/new', topic.id) + (unit ? '&unit=' + unit : ''));
  }
  if (id) notFound();
  if (area === 'history') return <HistoryView subject="PHYSICS" />;
  if (area === 'progress') return <ProgressView subject="PHYSICS" />;
  if (area === 'knowledge-map') {
    const query = await searchParams;
    const initialQuery = graphQuery(query);
    const firstTag = Array.isArray(query.topic) ? query.topic[0] : query.topic;
    const linkedTopic =
      physicsTopicForCode(query.question) ??
      physicsTopicForCode(query.node) ??
      physicsTopicForCode(firstTag);
    const topic = findPhysicsTopic(
      query[PHYSICS_TOPIC_PARAM] ?? linkedTopic?.id ?? (initialQuery ? MOMENTUM_TOPIC : undefined),
    );
    if (!topic) return <PhysicsTopicSelection path="/physics/knowledge-map" />;
    return (
      <>
        <Link className="btn" href="/physics/knowledge-map">
          选择专题
        </Link>
        <KnowledgeMap
          key={topic.id}
          subject="PHYSICS"
          initialQuery={initialQuery}
          physicsTopic={topic}
        />
      </>
    );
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
  return (
    <PhysicsLabEntry key={task ?? example ?? 'physics-studio'} task={task} example={example} />
  );
}

function PhysicsTopicSelection({ path }: { path: '/physics/learn' | '/physics/knowledge-map' }) {
  const graph = path === '/physics/knowledge-map';
  return (
    <TopicSelection
      title={graph ? '物理知识图谱' : '物理知识学习'}
      description="选择一个物理专题。"
      action={graph ? '查看图谱' : '进入学习'}
      topics={physicsTopics.map((topic) => ({ ...topic, href: physicsTopicHref(path, topic.id) }))}
    />
  );
}
