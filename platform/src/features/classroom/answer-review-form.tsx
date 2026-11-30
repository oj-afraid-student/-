'use client';
import { useRef, useState, type FormEvent } from 'react';
import { request, errorMessage } from '@/shared/api/client';
import type { ResultItem, TeacherAnswerReview } from '@/shared/contracts';
export function TeacherReviewFeedback({ review }: { review: TeacherAnswerReview }) {
  return (
    <section className="teacher-review-feedback" aria-label="教师复核反馈">
      <h3>教师复核：{review.decision === 'CORRECT' ? '正确（1分）' : '错误（0分）'}</h3>
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{review.feedback}</p>
      <small>
        {review.reviewerName} ·{' '}
        {new Date(review.reviewedAt).toLocaleString('zh-CN', { hour12: false })} · 第
        {review.revision}次复核
      </small>
    </section>
  );
}
export function AnswerReviewForm({
  item,
  endpoint,
  onSaved,
}: {
  item: ResultItem;
  endpoint: string;
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(!item.review),
    [decision, setDecision] = useState(item.review?.decision ?? ''),
    [feedback, setFeedback] = useState(item.review?.feedback ?? ''),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const requestId = useRef<string | null>(null);
  if (item.evaluation.status !== 'PENDING_REVIEW' && !item.review) return null;
  function change() {
    setConfirmed(false);
    requestId.current = null;
    setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !confirmed || !decision || !feedback.trim()) return;
    setBusy(true);
    setError('');
    try {
      await request('/api/v1', endpoint, {
        method: 'POST',
        body: {
          practiceItemId: item.practiceItemId,
          expectedRevision: item.review?.revision ?? 0,
          requestId: requestId.current ?? (requestId.current = crypto.randomUUID()),
          decision,
          feedback: feedback.trim(),
          confirmed: true,
        },
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="teacher-review-panel" aria-label="人工复核">
      {item.review && <TeacherReviewFeedback review={item.review} />}
      <h3>{item.review ? '更正人工复核结果' : '人工复核'}</h3>
      {!editing ? (
        <button className="btn" onClick={() => setEditing(true)}>
          修改复核结果
        </button>
      ) : (
        <form onSubmit={submit}>
          <p className="muted">先核对学生原作答与参考解析。当前每题1分，正确得1分，错误得0分。</p>
          <fieldset className="teacher-review-options" disabled={busy}>
            <legend>复核结论</legend>
            <label>
              <input
                type="radio"
                name={`decision-${item.practiceItemId}`}
                checked={decision === 'CORRECT'}
                onChange={() => {
                  setDecision('CORRECT');
                  change();
                }}
              />
              判为正确（1分）
            </label>
            <label>
              <input
                type="radio"
                name={`decision-${item.practiceItemId}`}
                checked={decision === 'INCORRECT'}
                onChange={() => {
                  setDecision('INCORRECT');
                  change();
                }}
              />
              判为错误（0分）
            </label>
          </fieldset>
          <label className="field">
            复核依据与反馈
            <textarea
              rows={3}
              maxLength={1200}
              required
              disabled={busy}
              value={feedback}
              placeholder="说明判定依据，反馈将同步给学生"
              onChange={(e) => {
                setFeedback(e.target.value);
                change();
              }}
            />
          </label>
          <label className="task-review-check">
            <input
              type="checkbox"
              disabled={busy}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            已核对原作答和参考解析，确认此判定
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="paper-actions">
            <button
              className="btn primary"
              type="submit"
              disabled={busy || !confirmed || !decision || !feedback.trim()}
            >
              {busy ? '正在保存…' : '保存复核结果'}
            </button>
            {item.review && (
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setDecision(item.review?.decision ?? '');
                  setFeedback(item.review?.feedback ?? '');
                  setConfirmed(false);
                  setError('');
                  requestId.current = null;
                }}
              >
                取消更正
              </button>
            )}
          </div>
          <p className="field-hint">保存后更新本次得分、学生结果与班级学情，并保留复核记录。</p>
        </form>
      )}
    </section>
  );
}
