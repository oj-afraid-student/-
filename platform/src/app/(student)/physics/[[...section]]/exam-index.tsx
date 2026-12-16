import Link from 'next/link';
import {
  getPhysicsExam,
  physicsExamEntries,
  physicsExamUnits,
} from '@/server/catalog/physics-exams';
import { physicsTopicHref, type PhysicsTopic } from '@/shared/physics-topics';
import { MathText, PageHead } from '@/shared/ui/common';
import { ExamChat } from '@/features/knowledge-map/knowledge-chat';

export function ExamIndex({ topic, focus }: { topic: PhysicsTopic; focus?: string }) {
  const href = physicsTopicHref('/physics/question-bank', topic.id);
  const topicUnits = physicsExamUnits.filter((unit) => topic.unitIds.includes(unit.id));
  const selected = topicUnits.find(
    (unit) => unit.id === focus || unit.sections.some((point) => point.id === focus),
  );
  const point = selected?.sections.find((section) => section.id === focus);
  const exams = physicsExamEntries.filter(
    (entry) =>
      entry.topicId === topic.id &&
      (!selected || entry.unitId === selected.id) &&
      (!point || entry.knowledgeId === point.id),
  );
  return (
    <>
      <PageHead
        title={topic.title}
        description={
          topicUnits.length
            ? '按知识点查找历年高考物理原题。'
            : '进入动量专题，按知识单元选择站内练习。'
        }
        actions={
          <>
            <Link className="btn" href="/physics/question-bank">
              选择专题
            </Link>
            <Link className="btn" href={physicsTopicHref('/physics/learn', topic.id)}>
              知识学习
            </Link>
          </>
        }
      />
      {topicUnits.length ? (
        <section className="panel stack">
          <nav className="row wrap" aria-label="按知识单元筛选">
            <Link className="btn small" href={href} aria-current={!selected ? 'page' : undefined}>
              全部单元
            </Link>
            {topicUnits.map((unit) => (
              <Link
                className="btn small"
                key={unit.id}
                href={href + '&focus=' + encodeURIComponent(unit.id)}
                aria-current={selected?.id === unit.id ? 'page' : undefined}
              >
                {unit.title}
              </Link>
            ))}
          </nav>
          <h2>
            {point?.title ?? selected?.title ?? '专题真题'} · {exams.length} 道
          </h2>
          <div className="classroom-table-wrap">
            <table className="classroom-table">
              <thead>
                <tr>
                  <th scope="col">原卷</th>
                  <th scope="col">题号</th>
                  <th scope="col">题型</th>
                  <th scope="col">知识点</th>
                  <th scope="col">题目</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((entry) => {
                  const unit = topicUnits.find((item) => item.id === entry.unitId)!;
                  const knowledge = unit.sections.find(({ id }) => id === entry.knowledgeId)!;
                  return (
                    <tr key={entry.id}>
                      <td>
                        {entry.year}年 {entry.paper}
                      </td>
                      <td>第 {entry.number} 题</td>
                      <td>{entry.type}</td>
                      <td>
                        <Link href={`/physics/learn/${unit.id}#section-${knowledge.id}`}>
                          {knowledge.title}
                        </Link>
                      </td>
                      <td>
                        <Link className="text-link" href={`/physics/question-bank/${entry.id}`}>
                          查看原题
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <Link className="btn primary" href="/physics/practice/new">
          开始动量练习
        </Link>
      )}
    </>
  );
}

export function ExamDetail({
  exam,
  topic,
}: {
  exam: NonNullable<ReturnType<typeof getPhysicsExam>>;
  topic: PhysicsTopic;
}) {
  const title = `${exam.year}年 ${exam.paper} · 第 ${exam.number} 题`;
  return (
    <>
      <PageHead
        title={title}
        description={`${topic.title} · ${exam.point} · ${exam.type}`}
        actions={
          <>
            <Link
              className="btn"
              href={physicsTopicHref('/physics/question-bank', topic.id) + '&focus=' + exam.unitId}
            >
              返回题库
            </Link>
            <a className="btn" href={exam.url} target="_blank" rel="noreferrer">
              核对原卷档案
            </a>
          </>
        }
      />
      <div className="knowledge-layout">
        <article className="panel knowledge-content">
          <MathText>{exam.stem}</MathText>
        </article>
        <aside className="stack sticky-aside">
          <div className="panel">
            <Link
              href={`/physics/learn/${exam.unitId}#section-${exam.knowledgeId}`}
              className="text-link"
            >
              学习关联知识点
            </Link>
            <Link
              href={
                physicsTopicHref('/physics/knowledge-map', topic.id) +
                '&node=' +
                encodeURIComponent('point:' + exam.knowledgeId) +
                '&question=' +
                encodeURIComponent(exam.id)
              }
              className="text-link"
            >
              打开专题知识图谱
            </Link>
          </div>
          <div className="panel">
            <ExamChat id={exam.id} title={title} physicsTopic={topic.id} />
          </div>
        </aside>
      </div>
    </>
  );
}
