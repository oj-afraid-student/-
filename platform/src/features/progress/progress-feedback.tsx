'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { useSession } from '@/features/auth/session';
import { QuestionContent, QuestionStructure } from '@/features/practice/question-renderer';
import { ApiClientError, errorMessage } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import type {
  LearningDiagnosis,
  ProgressEvidence,
  PublicQuestion,
  Subject,
} from '@/shared/contracts';
import { subjectPath } from '@/shared/subjects';
import { difficultyLabels, ErrorState, LoadingState, MathText } from '@/shared/ui/common';

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

function Evidence({ evidence }: { evidence: ProgressEvidence }) {
  return (
    <p className="muted small">
      {evidence.title} · 正确率 {percent.format(evidence.accuracy)}（{evidence.correctCount}/
      {evidence.gradedCount}）
      {evidence.insufficientEvidence && <span className="tag amber">证据不足</span>}
    </p>
  );
}

export function ProgressFeedback({
  subject,
  hasEvidence,
}: {
  subject: Subject;
  hasEvidence: boolean;
}) {
  const { api, expire } = useSession();
  const router = useRouter();
  const recommendations = useResource(
    useCallback(
      (signal: AbortSignal) =>
        hasEvidence ? api.recommendations(subject, signal) : Promise.resolve([]),
      [api, hasEvidence, subject],
    ),
  );
  const creating = useRef(false);
  const diagnosing = useRef(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [practiceError, setPracticeError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [diagnosis, setDiagnosis] = useState<LearningDiagnosis | null>(null);
  const [diagnosisError, setDiagnosisError] = useState('');

  async function startPractice(question: PublicQuestion) {
    if (creating.current) return;
    creating.current = true;
    setStarting(question.id);
    setPracticeError('');
    try {
      const practice = await api.createPractice({
        mode: 'EXPLICIT',
        ...(subject === 'PHYSICS' ? { subject } : {}),
        questionIds: [question.id],
        questionVersions: [question.version],
      });
      router.push(subjectPath(subject, `/practice/${encodeURIComponent(practice.id)}`));
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      if (error instanceof ApiClientError && (error.status === 404 || error.status === 409)) {
        recommendations.retry();
        setPracticeError('这道题的推荐已过期。请从更新后的列表预览并选择练习。');
      } else {
        setPracticeError(errorMessage(error));
      }
    } finally {
      creating.current = false;
      setStarting(null);
    }
  }

  async function generateDiagnosis() {
    if (!hasEvidence || diagnosing.current) return;
    diagnosing.current = true;
    setGenerating(true);
    setDiagnosisError('');
    try {
      setDiagnosis(await api.diagnoseLearning(subject));
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      setDiagnosisError(errorMessage(error));
    } finally {
      diagnosing.current = false;
      setGenerating(false);
    }
  }

  return (
    <div className="profile-feedback">
      <section className="panel profile-feedback-panel" aria-labelledby="profile-recommendations">
        <h2 id="profile-recommendations">个性化练习推荐</h2>
        <p className="field-hint">优先复习正确率较低的知识点。点击题目可预览题干与配图。</p>
        {practiceError && (
          <p className="notice error" role="alert">
            {practiceError}
          </p>
        )}
        {recommendations.loading && <LoadingState text="正在匹配练习…" />}
        {recommendations.error && (
          <ErrorState message={recommendations.error} retry={recommendations.retry} />
        )}
        {recommendations.data?.length === 0 && (
          <p className="muted">
            {hasEvidence
              ? '正式题库中暂无符合这些知识点的练习。'
              : '完成有判定结果的练习后，这里会推荐题目。'}
          </p>
        )}
        {!!recommendations.data?.length && (
          <ul className="profile-feedback-list">
            {recommendations.data.map(({ question, evidence }) => (
              <li key={`${question.id}:${question.version}`}>
                <details>
                  <summary>
                    <strong>{question.title}</strong>{' '}
                    <span className="code-label">{question.id}</span>
                  </summary>
                  <div className="question-expanded">
                    <QuestionContent question={question} />
                    <QuestionStructure question={question} />
                    {question.type === 'FILL_BLANK' && (
                      <ul>
                        {question.blanks.map((blank) => (
                          <li key={blank.id}>
                            {blank.label}
                            {blank.unit && `（${blank.unit}）`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </details>
                <Evidence evidence={evidence} />
                <div className="profile-feedback-actions">
                  <span className="tag">{difficultyLabels[question.difficulty]}</span>
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`练习 ${question.id}`}
                    disabled={starting !== null}
                    onClick={() => void startPractice(question)}
                  >
                    {starting === question.id ? '正在进入…' : '去练习'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel profile-feedback-panel" aria-labelledby="profile-diagnosis">
        <h2 id="profile-diagnosis">AI 学习诊断报告</h2>
        <p className="field-hint">根据已判作答的正确率和样本量，生成复习与练习建议。</p>
        {hasEvidence ? (
          <button
            type="button"
            className="btn primary"
            disabled={generating}
            onClick={() => void generateDiagnosis()}
          >
            {generating ? '正在生成诊断…' : diagnosis ? '重新生成诊断' : '生成学习诊断'}
          </button>
        ) : (
          <p className="muted">完成有判定结果的练习后，即可生成诊断。</p>
        )}
        {generating && (
          <p className="muted small" role="status">
            模型正在分析你的作答统计。
          </p>
        )}
        {diagnosisError && (
          <p className="notice error" role="alert">
            {diagnosisError}
          </p>
        )}
        {diagnosis && (
          <div className="profile-diagnosis-report" aria-live="polite">
            <p className="code-label">
              诊断依据 · 已判 {diagnosis.overall.gradedCount} 题次 · 正确{' '}
              {diagnosis.overall.correctCount} 题次
              {diagnosis.overall.accuracy !== null &&
                ` · 正确率 ${percent.format(diagnosis.overall.accuracy)}`}
            </p>
            <p className="field-hint">
              知识点至少需要 {diagnosis.minimumGradedCount} 个已判样本才达到参考门槛。
            </p>
            <MathText>{diagnosis.summary}</MathText>
            <ul className="profile-feedback-list">
              {diagnosis.suggestions.map(({ evidence, study, practice }) => (
                <li key={evidence.id}>
                  <Evidence evidence={evidence} />
                  <h3>怎么复习</h3>
                  <MathText>{study}</MathText>
                  <h3>怎么练习</h3>
                  <MathText>{practice}</MathText>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
