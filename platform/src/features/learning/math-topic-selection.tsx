import Link from 'next/link';
import { mathTopicHref, mathTopics } from '@/shared/math-topics';
import { PageHead } from '@/shared/ui/common';
import { Icon } from '@/shared/ui/icons';

export function MathTopicSelection({ path }: { path: '/learn' | '/knowledge-map' }) {
  const graph = path === '/knowledge-map';
  return (
    <TopicSelection
      title={graph ? '知识图谱' : '知识学习'}
      description="选择一个数学专题。"
      action={graph ? '查看图谱' : '进入学习'}
      topics={mathTopics.map((topic) => ({ ...topic, href: mathTopicHref(path, topic.id) }))}
    />
  );
}

export function TopicSelection({
  title,
  description,
  action,
  topics,
}: {
  title: string;
  description: string;
  action: string;
  topics: { id: string; title: string; href: string }[];
}) {
  return (
    <>
      <PageHead title={title} description={description} />
      <div className="unit-grid">
        {topics.map((topic) => (
          <article className="panel unit-card" key={topic.id}>
            <h2>{topic.title}</h2>
            <Link className="unit-link" href={topic.href}>
              {action}
              <Icon name="arrow" />
            </Link>
          </article>
        ))}
      </div>
    </>
  );
}
