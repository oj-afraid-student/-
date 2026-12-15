import Link from 'next/link';
import { MathTopicSelection } from '@/features/learning/math-topic-selection';
import { KnowledgeMap } from '@/features/knowledge-map/knowledge-map';
import { graphQuery } from '@/features/knowledge-map/graph-query';
import { findMathTopic, MATH_TOPIC_PARAM, SOLID_GEOMETRY } from '@/shared/math-topics';
import '@/features/knowledge-map/knowledge-map.css';

export default async function KnowledgeMapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const initialQuery = graphQuery(query);
  const topic = findMathTopic(query[MATH_TOPIC_PARAM] ?? (initialQuery ? SOLID_GEOMETRY : null));
  if (!topic) return <MathTopicSelection path="/knowledge-map" />;
  return (
    <>
      <Link className="btn" href="/knowledge-map">
        选择专题
      </Link>
      <KnowledgeMap key={topic.id} initialQuery={initialQuery} mathTopic={topic} />
    </>
  );
}
