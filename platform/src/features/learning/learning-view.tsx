'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/features/auth/session';
import { ApiClientError, errorMessage } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import {
  EmptyState,
  ErrorState,
  GeometryFigure,
  LoadingState,
  MathText,
  PageHead,
} from '@/shared/ui/common';
import { GeometryArt, Icon } from '@/shared/ui/icons';
import type { KnowledgeSummary, Subject } from '@/shared/contracts';
import { subjectPath } from '@/shared/subjects';
import {
  mathTopicForUnits,
  mathTopicHref,
  SOLID_GEOMETRY,
  type MathTopic,
} from '@/shared/math-topics';
import {
  MOMENTUM_TOPIC,
  physicsTopicForCode,
  physicsTopicHref,
  type PhysicsTopic,
} from '@/shared/physics-topics';

export function LearningList({
  subject = 'MATH',
  mathTopic,
  physicsTopic,
}: {
  subject?: Subject;
  mathTopic?: MathTopic;
  physicsTopic?: PhysicsTopic;
}) {
  const { api, user } = useSession();
  const physics = subject === 'PHYSICS';
  const loader = useCallback(
    (signal: AbortSignal) => api.knowledgePoints(signal, subject),
    [api, subject],
  );
  const state = useResource(loader);
  if (state.loading) return <LoadingState />;
  if (state.error) return <ErrorState message={state.error} retry={state.retry} />;
  const topic = physicsTopic ?? mathTopic;
  const units = (state.data ?? [])
    .filter((unit) => !topic || topic.unitIds.includes(unit.id))
    .sort((a, b) => a.order - b.order);
  const geometry = mathTopic?.id === SOLID_GEOMETRY;
  const momentum = physics && (!physicsTopic || physicsTopic.id === MOMENTUM_TOPIC);
  return (
    <>
      <PageHead
        eyebrow="LEARNING / 知识学习"
        title={topic?.title ?? `你好，${user?.username ?? '同学'}`}
        description={
          momentum
            ? '从动量和冲量出发，学习动量定理与动量守恒定律。'
            : geometry
              ? '从空间关系出发，把条件、图形与推理连在一起。'
              : '按单元学习，练习对应知识点。'
        }
        actions={
          topic && (
            <>
              <Link className="btn" href={subjectPath(subject, '/learn')}>
                选择专题
              </Link>
              {physicsTopic && !momentum && (
                <Link
                  className="btn"
                  href={physicsTopicHref('/physics/question-bank', physicsTopic.id)}
                >
                  查看专题真题
                </Link>
              )}
            </>
          )
        }
      />
      {(momentum || geometry) && (
        <section className="learning-hero">
          <div>
            <span className="tag hero-tag">{physics ? '高中物理' : '高中数学 · 立体几何'}</span>
            {physics ? (
              <>
                <h2>动量及其守恒定律</h2>
                <p>从物体的动量变化出发，分析碰撞、反冲和多阶段运动。</p>
              </>
            ) : (
              <>
                <h2>
                  看懂一个图形，
                  <br />
                  建立一条推理路径。
                </h2>
                <p>
                  先理解概念成立的条件，再用练习检验思考。
                  <br />
                  每一次作答，都是连接知识的一步。
                </p>
              </>
            )}
            <Link className="btn primary" href={subjectPath(subject, '/practice/new')}>
              开始自主练习
              <Icon name="arrow" />
            </Link>
          </div>
          {physics ? (
            <MathText className="physics-hero-formula">{String.raw`$$\vec p = m\vec v$$`}</MathText>
          ) : (
            <GeometryArt />
          )}
        </section>
      )}
      <div className="learning-strip">
        <span>
          <b>{units.filter((unit) => !unit.extension).length}</b> 核心单元
        </span>
        <span>
          <b>{units.filter((unit) => unit.extension).length}</b> 拓展单元
        </span>
        <span>
          <Icon name="book" />
          概念 · 条件 · 例题 · 易错点
        </span>
      </div>
      {!units.length ? (
        <EmptyState title="暂时没有可学习的单元">课程内容准备完成后会出现在这里。</EmptyState>
      ) : (
        <>
          {[false, true]
            .filter((extension) => units.some((unit) => unit.extension === extension))
            .map((extension) => (
              <section key={String(extension)}>
                <div className="section-head">
                  <div>
                    <p className="eyebrow">
                      {extension ? 'EXPLORE FURTHER' : 'BUILD THE FOUNDATION'}
                    </p>
                    <h2>
                      {extension ? '拓展与综合' : geometry ? '从基础建立空间观念' : '核心知识'}
                    </h2>
                  </div>
                  <span className="muted small">
                    {extension
                      ? '把已有关系用于更复杂的问题'
                      : '按目录学习，也可以选择需要巩固的单元'}
                  </span>
                </div>
                <div className="unit-grid">
                  {units
                    .filter((unit) => unit.extension === extension)
                    .map((unit) => (
                      <UnitCard key={unit.id} unit={unit} subject={subject} />
                    ))}
                </div>
              </section>
            ))}
        </>
      )}
    </>
  );
}
function UnitCard({ unit, subject }: { unit: KnowledgeSummary; subject: Subject }) {
  return (
    <article className={`panel unit-card ${unit.extension ? 'extension' : ''}`}>
      <div className="unit-card-top">
        <span className="unit-symbol">
          <Icon name={unit.extension ? 'diamond' : 'book'} />
        </span>
        <span className="code-label">{unit.id}</span>
      </div>
      <span className="tag">
        {unit.extension ? '拓展单元' : `核心单元 ${String(unit.order).padStart(2, '0')}`}
      </span>
      <h3>{unit.title}</h3>
      <p>{unit.summary}</p>
      <div className="unit-card-meta">
        <span>{unit.knowledgeIds.length} 个知识点</span>
        {!!unit.questionIds.length && <span>{unit.questionIds.length} 道关联练习</span>}
      </div>
      <Link
        className="unit-link"
        href={subjectPath(subject, `/learn/${encodeURIComponent(unit.id)}`)}
      >
        进入学习
        <Icon name="arrow" />
      </Link>
    </article>
  );
}
export function KnowledgeView({ id, subject = 'MATH' }: { id: string; subject?: Subject }) {
  const { api, expire } = useSession();
  const router = useRouter();
  const loader = useCallback(
    (signal: AbortSignal) => api.knowledgePoint(id, signal, subject),
    [api, id, subject],
  );
  const state = useResource(loader);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function practice() {
    setBusy(true);
    setError('');
    try {
      const result = await api.createPractice({
        mode: 'FILTERED',
        knowledgePointId: id,
        ...(subject === 'PHYSICS' ? { subject } : {}),
      });
      router.push(subjectPath(subject, `/practice/${encodeURIComponent(result.id)}`));
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  if (state.loading) return <LoadingState />;
  if (state.error) return <ErrorState message={state.error} retry={state.retry} />;
  const unit = state.data;
  if (!unit) return null;
  const mathTopic = subject === 'MATH' ? mathTopicForUnits([unit.id]) : undefined;
  const physicsTopic = subject === 'PHYSICS' ? physicsTopicForCode(unit.id) : undefined;
  const examHref =
    physicsTopic && physicsTopic.id !== MOMENTUM_TOPIC
      ? physicsTopicHref('/physics/question-bank', physicsTopic.id) +
        '&focus=' +
        encodeURIComponent(unit.id)
      : undefined;
  return (
    <>
      <PageHead
        eyebrow={`${unit.id} / 知识单元`}
        title={unit.title}
        description={unit.summary}
        actions={
          <Link
            className="btn"
            href={
              physicsTopic
                ? physicsTopicHref('/physics/learn', physicsTopic.id)
                : mathTopic
                  ? mathTopicHref('/learn', mathTopic.id)
                  : subjectPath(subject, '/learn')
            }
          >
            返回目录
          </Link>
        }
      />
      <div className="knowledge-layout">
        <article className="panel knowledge-content">
          <div className="row wrap">
            <span className="tag green">{unit.extension ? '拓展单元' : '核心单元'}</span>
            <span className="muted small">
              {unit.sections.length} 个知识点
              {!!unit.questionIds.length && ` · ${unit.questionIds.length} 道关联练习`}
            </span>
          </div>
          {unit.figures.map((figure) => (
            <GeometryFigure key={figure.id} figure={figure} />
          ))}
          {unit.sections.map((section, index) => (
            <section id={`section-${section.id}`} className="knowledge-section" key={section.id}>
              <div className="row">
                <span className="section-number">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <span className="code-label">{section.id}</span>
                  <h2>{section.title}</h2>
                </div>
              </div>
              {section.paragraphs.map((paragraph, i) => {
                const colon = paragraph.indexOf('：');
                const label = colon > 0 && colon < 10 ? paragraph.slice(0, colon) : '';
                return (
                  <div
                    key={i}
                    className={`knowledge-paragraph ${label === '易错' ? 'pitfall' : label === '例' || label === '例题' ? 'example' : ''}`}
                  >
                    {label && <span className="paragraph-label">{label}</span>}
                    <MathText>{label ? paragraph.slice(colon + 1) : paragraph}</MathText>
                  </div>
                );
              })}
            </section>
          ))}
        </article>
        <aside className="stack sticky-aside">
          <div className="panel">
            <h2>本单元路径</h2>
            <nav className="section-navigation" aria-label="知识点目录">
              {unit.sections.map((section) => (
                <a key={section.id} href={`#section-${section.id}`}>
                  {section.title}
                </a>
              ))}
            </nav>
          </div>
          {examHref && (
            <div className="panel soft">
              <h2>关联真题</h2>
              <Link className="text-link" href={examHref}>
                按本单元查找真题
              </Link>
            </div>
          )}
          {!!unit.questionIds.length && (
            <div className="panel soft">
              <Icon name="pen" />
              <h2>用练习检验理解</h2>
              <p>完成本单元关联的 {unit.questionIds.length} 道题，记录你的独立思考过程。</p>
              {error && (
                <p className="notice error" role="alert">
                  {error}
                </p>
              )}
              <button className="btn primary wide" onClick={() => void practice()} disabled={busy}>
                {busy ? '正在创建练习…' : '开始单元练习'}
                <Icon name="arrow" />
              </button>
              <Link
                className="text-link"
                href={subjectPath(subject, `/practice/new?unit=${encodeURIComponent(unit.id)}`)}
              >
                自行选择题型与难度
              </Link>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
