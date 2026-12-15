import Link from 'next/link';
import type { StudyProblem } from '@/shared/study-contract';
import { MathText } from '@/shared/ui/common';
import type { GraphNode } from './graph-model';

export function TopicPaths({
  nodes,
  uploadedProblem,
  leafIds,
  focusId,
  select,
  partial,
  otherTopicLinks,
}: {
  nodes: GraphNode[];
  uploadedProblem?: StudyProblem;
  leafIds: Set<string>;
  focusId: string;
  select: (id: string) => void;
  partial: boolean;
  otherTopicLinks?: { title: string; href: string }[];
}) {
  const byParent = new Map<string | null, GraphNode[]>();
  for (const node of nodes) {
    const siblings = byParent.get(node.parentId) ?? [];
    siblings.push(node);
    byParent.set(node.parentId, siblings);
  }

  function branches(parent: string | null) {
    const children = byParent.get(parent);
    if (!children?.length) return null;
    return (
      <ul>
        {children.map((node) => (
          <li key={node.id}>
            <button
              type="button"
              className="km-topic-node"
              data-node-id={node.id}
              data-topic-kind={leafIds.has(node.id) ? 'match' : 'ancestor'}
              aria-current={focusId === node.id ? 'location' : undefined}
              onClick={() => select(node.id)}
            >
              <span>{node.label}</span>
              {leafIds.has(node.id) && <small>命中知识点</small>}
            </button>
            {branches(node.id)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="km-topic-paths" aria-label="上传题知识点路径">
      {uploadedProblem && (
        <details className="km-detail">
          <summary>{uploadedProblem.title}</summary>
          <MathText>{uploadedProblem.text}</MathText>
        </details>
      )}
      <h3>本题涉及的知识路径</h3>
      {!!otherTopicLinks?.length && (
        <nav className="row wrap" aria-label="本题关联的其他专题">
          {otherTopicLinks.map(({ title, href }) => (
            <Link className="btn small" key={href} href={href}>
              {title}
            </Link>
          ))}
        </nav>
      )}
      {leafIds.size > 0 ? (
        <>
          <p>已定位 {leafIds.size} 个知识点及其上级。点击任一节点在圈图中定位。</p>
          {partial && <p role="status">部分标签在当前图谱目录中找不到对应节点。</p>}
          {branches(null)}
        </>
      ) : (
        <p role="status">当前图谱找不到这些知识点。</p>
      )}
    </section>
  );
}
