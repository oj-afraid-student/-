'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import type { Subject } from '@/shared/contracts';
import { subjectPath } from '@/shared/subjects';
import { MOMENTUM_TOPIC, physicsTopicHref } from '@/shared/physics-topics';
import { useSession } from '@/features/auth/session';
import { ApiClientError, errorMessage } from '@/shared/api/client';
import { GeometryFigure, MathText } from '@/shared/ui/common';
import type { GraphNode, GraphQuestion, GraphStructure } from './graph-model';

interface QuestionPanelProps {
  subject: Subject;
  physicsTopic?: string;
  data: GraphStructure;
  focus: GraphNode;
  questions: GraphQuestion[];
  select: (id: string, question?: string) => void;
  questionId: string | null;
  selectQuestion: (id: string) => void;
}

interface UploadPanel {
  active: boolean;
  onChange: (active: boolean) => void;
  content: ReactNode;
}

export function KnowledgePanel({
  upload,
  ...props
}: QuestionPanelProps & { upload?: UploadPanel }) {
  const panel = useRef<HTMLElement>(null);
  const uploadActive = upload?.active ?? false;

  useLayoutEffect(() => {
    panel.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [uploadActive]);

  return (
    <section className="km-questions" aria-label="关联题目" ref={panel}>
      <header>
        <h2>关联题目</h2>
        {!uploadActive && <span className="tag">{props.questions.length} 道</span>}
      </header>
      <div className="km-tabs" role="group" aria-label="关联题目栏目">
        {upload ? (
          <>
            <button
              type="button"
              aria-pressed={!uploadActive}
              onClick={() => upload.onChange(false)}
            >
              知识点题目
            </button>
            <button type="button" aria-pressed={uploadActive} onClick={() => upload.onChange(true)}>
              上传题目
            </button>
          </>
        ) : (
          <>
            <span aria-current="page">知识点题目</span>
            <Link href={subjectPath(props.subject, '/study')}>
              上传题目 <span aria-hidden="true">→</span>
            </Link>
          </>
        )}
      </div>
      {uploadActive ? (
        upload?.content
      ) : (
        <QuestionPanelContent key={props.focus.id} {...props} panel={panel} />
      )}
    </section>
  );
}

function QuestionPanelContent({
  data,
  focus,
  questions,
  select,
  questionId,
  selectQuestion,
  subject,
  physicsTopic,
  panel,
}: QuestionPanelProps & { panel: RefObject<HTMLElement | null> }) {
  const requestedIndex = questions.findIndex((question) => question.id === questionId);
  const index = Math.max(0, requestedIndex);
  const [busy, setBusy] = useState<'one' | 'group' | null>(null);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const active = useRef(false);
  const { api, expire } = useSession();
  const router = useRouter();
  const question = questions[index];
  const examHref =
    physicsTopic && physicsTopic !== MOMENTUM_TOPIC
      ? physicsTopicHref('/physics/question-bank', physicsTopic) +
        (focus.code ? '&focus=' + encodeURIComponent(focus.code) : '')
      : undefined;
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    panel.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [index, panel]);
  const children = data.nodes.filter((n) => n.parentId === focus.id);
  async function practice(mode: 'one' | 'group') {
    if (
      !question ||
      question.readingOnly ||
      locked.current ||
      (mode === 'group' && questions.length > 100)
    )
      return;
    locked.current = true;
    setBusy(mode);
    setError('');
    const questionIds = mode === 'one' ? [question.id] : questions.map((entry) => entry.id);
    try {
      const result = await api.createPractice({
        mode: 'EXPLICIT',
        questionIds,
        ...(subject === 'PHYSICS' ? { subject } : {}),
      });
      if (active.current)
        router.push(subjectPath(subject, '/practice/' + encodeURIComponent(result.id)));
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiClientError && error.status === 401) expire();
      setError(
        error instanceof ApiClientError && error.status === 404
          ? '关联题的发布状态有更新，请刷新题目后重试。'
          : errorMessage(error),
      );
    } finally {
      locked.current = false;
      if (active.current) setBusy(null);
    }
  }
  function change(next: number) {
    const selected = questions[next];
    if (!selected) return;
    selectQuestion(selected.id);
    setError('');
  }
  return (
    <>
      <p className="km-context" aria-live="polite">
        当前节点：<b>{focus.label}</b>
      </p>
      <details className="km-detail" key={focus.id}>
        <summary>知识详情{focus.code ? ' · ' + focus.code : ''}</summary>
        {focus.summary && <MathText>{focus.summary}</MathText>}
        {focus.paragraphs?.map((p, i) => (
          <MathText key={i}>{p}</MathText>
        ))}
        {!focus.paragraphs?.length && <p>选择下级知识点，阅读概念、条件与方法。</p>}
        {children.map((n) => (
          <button className="km-child-link" key={n.id} onClick={() => select(n.id)}>
            {n.label} ›
          </button>
        ))}
        {focus.detailHref && (
          <p>
            <Link href={focus.detailHref}>打开该单元的知识详情</Link>
          </p>
        )}
        {focus.figures?.map((f) => (
          <GeometryFigure key={f.id} figure={f} />
        ))}
      </details>
      {examHref && (
        <p>
          <Link className="text-link" href={examHref}>
            查看此知识范围的真题
          </Link>
        </p>
      )}
      {questionId && requestedIndex < 0 && (
        <p className="notice amber" role="status">
          原题当前不在此节点的关联题目中，可查看下方其他关联题。
        </p>
      )}
      {question ? (
        <>
          <label className="km-picker">
            选择关联题目
            <select
              aria-label="选择关联题目"
              value={index}
              disabled={Boolean(busy)}
              onChange={(e) => change(Number(e.target.value))}
            >
              {questions.map((q, i) => (
                <option key={q.id} value={i}>
                  {q.id} · {q.title}
                </option>
              ))}
            </select>
          </label>
          <article className="km-question-card" key={question.id} aria-label="当前关联题目">
            <div className="row wrap">
              <span className="code-label">
                {question.id} · {question.examType ?? '第 ' + question.version + ' 版'} ·{' '}
                {index + 1}/{questions.length}
              </span>

              {question.needsReview && <span className="tag amber">内容待复核</span>}
            </div>
            {question.examType && <span className="tag">高考真题 · 阅读</span>}
            <h3>{question.title}</h3>
            <MathText className="question-stem">{question.stem}</MathText>
            {question.examType && <ExamImages stem={question.stem} />}
            {question.figures.map((f) => (
              <GeometryFigure key={f.id} figure={f} />
            ))}
            {question.options?.map((o) => (
              <div className="km-option" key={o.id}>
                <b>{o.id}.</b>
                <MathText displayFractions>{o.text}</MathText>
              </div>
            ))}
            {question.prompts?.map((p, i) => (
              <MathText key={p.id}>{'（' + (i + 1) + '）' + p.prompt}</MathText>
            ))}
            <div className="km-tags" aria-label="题目关联知识点">
              {question.knowledgeIds.map((id) => {
                const n = data.nodes.find((n) => n.kind === 'point' && n.code === id);
                return n ? (
                  <button key={id} onClick={() => select(n.id, question.id)} title={n.label}>
                    {n.label}
                  </button>
                ) : null;
              })}
            </div>
          </article>
          <div className="km-question-actions">
            <button
              className="btn small"
              disabled={index === 0 || Boolean(busy)}
              onClick={() => change(index - 1)}
            >
              上一题
            </button>
            <button
              className="btn small"
              disabled={index === questions.length - 1 || Boolean(busy)}
              onClick={() => change(index + 1)}
            >
              下一题
            </button>
            {question.examType ? (
              <Link
                className="btn small primary"
                href={'/physics/question-bank/' + encodeURIComponent(question.id)}
              >
                真题详情
              </Link>
            ) : (
              <button
                className="btn small primary"
                disabled={Boolean(busy)}
                onClick={() => void practice('one')}
              >
                {busy === 'one' ? '正在创建…' : '练习此题'}
              </button>
            )}
          </div>
          {!question.readingOnly && questions.length > 1 && questions.length <= 100 && (
            <button
              className="btn small wide"
              disabled={Boolean(busy)}
              onClick={() => void practice('group')}
            >
              {busy === 'group' ? '正在创建…' : `练习本节点全部 ${questions.length} 题`}
            </button>
          )}
          {questions.length > 100 && (
            <p className="km-future-note">整组练习最多 100 题，请选择下级节点缩小范围。</p>
          )}
          {error && (
            <p role="alert" className="notice error">
              {error}
            </p>
          )}
        </>
      ) : (
        <div className="km-empty" role="status">
          <h3>暂无关联题目</h3>
          <p>可以先阅读知识详情，或选择其他知识点。</p>
        </div>
      )}
    </>
  );
}

// The archive also contains PDFs. Keep their original Markdown links, and preview image files only.
function ExamImages({ stem }: { stem: string }) {
  const images = Array.from(
    stem.matchAll(
      /\[([^\]]+)\]\((https:\/\/github\.com\/YLXDXX\/gaokao-physics-archive\/blob\/[a-f0-9]{40}\/[^)\s]+\.(?:png|svg))\)/gi,
    ),
  );
  if (!images.length) return null;
  return (
    <div className="km-exam-images">
      {images.map(([, label, url], i) => (
        <a key={i} href={url} target="_blank" rel="noreferrer">
          <Image
            unoptimized
            src={url
              .replace('https://github.com/', 'https://raw.githubusercontent.com/')
              .replace('/blob/', '/')}
            width={300}
            height={180}
            alt={label}
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
          />
          {label} · 查看原图
        </a>
      ))}
    </div>
  );
}
