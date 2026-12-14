import Link from 'next/link';
import { mathTopicHref, mathTopics } from '@/shared/math-topics';
import { PageHead } from '@/shared/ui/common';
import { Icon } from '@/shared/ui/icons';

export function MathTopicSelection({ path }: { path: '/learn' | '/knowledge-map' }) {
  const graph = path === '/knowledge-map';
  return (
    <>
      <PageHead title={graph ? '知识图谱' : '知识学习'} description="选择一个数学专题。" />
      <div className="unit-grid">
        {mathTopics.map((topic) => (
          <article className="panel unit-card" key={topic.id}>
            <h2>{topic.title}</h2>
            <Link className="unit-link" href={mathTopicHref(path, topic.id)}>
              {graph ? '查看图谱' : '进入学习'}
              <Icon name="arrow" />
            </Link>
          </article>
        ))}
      </div>
    </>
  );
}
