import { KnowledgeMap } from '@/features/knowledge-map/knowledge-map';
import { graphQuery } from '@/features/knowledge-map/graph-query';
import '@/features/knowledge-map/knowledge-map.css';

export default async function KnowledgeMapPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <KnowledgeMap initialQuery={graphQuery(await searchParams)} />;
}
