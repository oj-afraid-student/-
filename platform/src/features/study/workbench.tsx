'use client';
import { FigureCrop } from '@/shared/ui/figure-crop';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MathText, PageHead } from '@/shared/ui/common';
import { request, errorMessage } from '@/shared/api/client';
import { AI_REQUEST_TIMEOUT_MS, HINT_REQUEST_TIMEOUT_MS } from '@/shared/api/timeouts';
import { preparePhoto } from '@/shared/prepare-photo';
import type { Subject } from '@/shared/contracts';
import type { StudyProblem, StudyGuidance } from '@/shared/study-contract';
import { useSession } from '@/features/auth/session';
import {
  STUDY_RETURN_PARAM,
  topicsForTags,
  studyReturnHref,
  uploadedTopicHref,
} from '@/shared/api/knowledge-tags';
import { StudyKnowledgeLinks } from './study-knowledge-links';
import {
  studySession,
  saveStudyReturn,
  STUDY_KNOWLEDGE_ANCHOR,
  type StudyKnowledgeSelection,
} from './study-return';
import './workbench.css';
import { VisualizeButton } from '@/features/geometry/visualize-button';
import { isSpatialStudyProblem } from '@/features/geometry/spatial-study';
import { PhysicsDrawing } from '@/features/physics/physics-drawing';
import { PhysicsVisualizeButton } from '@/features/physics/physics-visualize-button';
import { DiagramRedraw } from '@/shared/ui/diagram-redraw';
import type { CandidateDiagram } from '@/shared/candidate-diagram';
const idle = () => 'idle' as const;
const noSubscription = () => () => {};
export function StudyWorkbench({ subject = 'MATH' }: { subject?: Subject }) {
  const physics = subject === 'PHYSICS';
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useSession();
  const returnId = searchParams.get(STUDY_RETURN_PARAM);
  const session = studySession(user?.id, returnId, subject);
  const [restored] = useState(() => session?.draft);
  const [text, setText] = useState(restored?.text ?? ''),
    [photo, setPhoto] = useState(restored?.photo ?? ''),
    [photoName, setPhotoName] = useState(restored?.photoName ?? ''),
    [preparingPhoto, setPreparingPhoto] = useState(false),
    [photoError, setPhotoError] = useState(''),
    [problem, setProblem] = useState<StudyProblem | null>(restored?.problem ?? null),
    [confirmed, setConfirmed] = useState(!!restored),
    [selected, setSelected] = useState(restored?.selectedQuestion ?? 0),
    [answers, setAnswers] = useState<Record<number, string>>(restored?.answers ?? {}),
    [followup, setFollowup] = useState(restored?.followup ?? ''),
    [guidance, setGuidance] = useState<StudyGuidance | null>(restored?.guidance ?? null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const task = confirmed && session?.draft.problem === problem ? session?.simulation : undefined;
  const phase = useSyncExternalStore(
    task?.subscribe ?? noSubscription,
    task?.snapshot ?? idle,
    idle,
  );
  const resume = phase !== 'idle';
  const pending = useRef<AbortController | null>(null);
  const [fullPhoto, setFullPhoto] = useState(restored?.fullPhoto ?? '');
  function changeRegion(url: string) {
    setPhoto(url);
    setProblem(null);
    setGuidance(null);
    setConfirmed(false);
    setCroppedPhoto('');
    setRedrawn(null);
    setError('');
  }
  const [croppedPhoto, setCroppedPhoto] = useState(restored?.croppedPhoto ?? '');
  const [redrawn, setRedrawn] = useState<{ diagram: CandidateDiagram; photo: string } | null>(
    restored?.redrawn ?? null,
  );
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const anchorTop = restored?.anchorTop;
    if (anchorTop === undefined) return;
    const frame = window.requestAnimationFrame(() => {
      const anchor = document.getElementById(STUDY_KNOWLEDGE_ANCHOR);
      if (anchor)
        window.scrollBy({
          top: anchor.getBoundingClientRect().top - anchorTop,
          behavior: 'instant',
        });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [restored]);

  function rememberStudy(knowledge?: StudyKnowledgeSelection) {
    if (!problem || !confirmed || !user) return;
    const anchor = knowledge ? document.getElementById(STUDY_KNOWLEDGE_ANCHOR) : null;
    const returnId = saveStudyReturn(
      user.id,
      {
        text,
        photo,
        photoName,
        fullPhoto,
        problem,
        selectedQuestion: selected,
        answers,
        followup,
        guidance,
        redrawn,
        croppedPhoto,
        knowledge:
          knowledge ?? (session?.draft.problem === problem ? session.draft.knowledge : undefined),
        anchorTop: anchor?.getBoundingClientRect().top,
      },
      subject,
    );
    window.history.replaceState(null, '', studyReturnHref(returnId, subject));
    return returnId;
  }
  function locateKnowledge(knowledge: StudyKnowledgeSelection) {
    const returnId = rememberStudy(knowledge);
    if (!returnId) return;
    const [topic] = topicsForTags(knowledge.result.tags, knowledge.selected, subject);
    router.push(uploadedTopicHref(knowledge.selected, returnId, subject, topic?.id));
  }
  async function choose(file: File) {
    setBusy(true);
    setPreparingPhoto(true);
    setPhotoError('');
    setError('');
    try {
      setPhoto(await preparePhoto(file));
      setFullPhoto('');
      setPhotoName(file.name);
      setRedrawn(null);
      setCroppedPhoto('');
      setProblem(null);
      setConfirmed(false);
      setGuidance(null);
    } catch (e) {
      setPhotoError(errorMessage(e) + (photo ? ' 原先选好的图片仍保留。' : ''));
    } finally {
      setPreparingPhoto(false);
      setBusy(false);
    }
  }
  async function run(action: 'recognize' | 'hint') {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    if (action === 'recognize') setGuidance(null);
    try {
      if (action === 'recognize') {
        const result = await request<StudyProblem>('/api/v1', '/ai/study', {
          method: 'POST',
          body: { action, subject, text, ...(photo ? { photo } : {}) },
          signal: controller.signal,
          timeoutMs: AI_REQUEST_TIMEOUT_MS * 2,
        });
        setProblem(result);
        setRedrawn(null);
        setCroppedPhoto('');
        setConfirmed(false);
        setSelected(0);
        setAnswers({});
        setFollowup('');
      } else if (problem) {
        setGuidance(
          await request<StudyGuidance>('/api/v1', '/ai/study', {
            method: 'POST',
            body: {
              action,
              ...(physics ? { subject } : {}),
              problem,
              question: selected,
              progress: answers[selected] || '',
              followup,
              previousProgress: Object.entries(answers)
                .filter(([index, value]) => Number(index) < selected && value.trim())
                .sort(([left], [right]) => Number(left) - Number(right))
                .map(([index, progress]) => ({ question: Number(index), progress })),
            },
            signal: controller.signal,
            timeoutMs: HINT_REQUEST_TIMEOUT_MS,
          }),
        );
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(errorMessage(e));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const invalidProblem =
    !!problem &&
    (!problem.text.trim() ||
      problem.questions.some((q) => !q.trim()) ||
      problem.questions.length > 15);
  function edit(next: StudyProblem) {
    setRedrawn(null);
    setCroppedPhoto('');
    setProblem(next);
    setConfirmed(false);
    setGuidance(null);
  }
  return (
    <>
      <PageHead
        eyebrow="AI / 自主学题"
        title={physics ? '物理拍照学题' : '拍照学题'}
        description="上传自己的题目，核对条件，再从一个分问开始思考。"
      />
      {resume && (
        <aside
          className="panel study-simulation"
          data-phase={phase}
          role="status"
          aria-live="polite"
        >
          <strong>
            {physics ? '物理仿真' : '几何模型'}
            {phase === 'ready'
              ? '已完成'
              : phase === 'failed'
                ? '生成失败，原题和作答已保留'
                : '正在后台生成，可以继续作答'}
          </strong>
          <button
            className="btn primary"
            type="button"
            disabled={busy}
            onClick={() => {
              const id = rememberStudy();
              if (id) router.push((physics ? '/physics/geometry' : '/geometry') + '?task=' + id);
            }}
          >
            {phase === 'ready'
              ? '查看仿真结果'
              : phase === 'failed'
                ? '查看原因并重试'
                : '回到本次仿真'}
          </button>
        </aside>
      )}
      <div className="study-grid">
        <section className="panel study-stack">
          <h2>1 · 导入题目</h2>
          <label className="field">
            <span>题目文字或补充说明</span>
            <textarea
              rows={5}
              placeholder="可输入完整题目；图片中有多题时，可写“只识别第16题”或说明主体位置。"
              maxLength={12000}
              value={text}
              disabled={busy}
              onChange={(e) => {
                setText(e.target.value);
                setProblem(null);
                setGuidance(null);
                setConfirmed(false);
              }}
            />
          </label>
          <div className="study-upload">
            <label className="field">
              <span>上传题目图片</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void choose(f);
                }}
              />
            </label>
            <label className="field">
              <span>手机拍照</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void choose(f);
                }}
              />
            </label>
          </div>
          <p className="field-hint">
            支持 JPG / PNG / WebP，最大 15 MB。照片将发送给模型识别；本页内容尚不保存，刷新会清空。
          </p>
          {preparingPhoto && <p role="status">正在处理图片，请稍候…</p>}
          {photoError && (
            <p role="alert" className="field-error">
              {photoError}
            </p>
          )}
          {photo && (
            <div className="study-photo-preview">
              <p role="status">
                <strong>图片已选择，可以识别</strong>
                <br />
                <span>{photoName}</span>
              </p>
              <Image
                src={photo}
                alt={'待识别题图：' + photoName}
                width={600}
                height={400}
                unoptimized
                className="study-photo-image"
              />
              <details>
                <summary className="btn">框选主问题 · 排除邻题</summary>
                <FigureCrop
                  region
                  photo={fullPhoto || photo}
                  disabled={busy}
                  onApply={(url) => {
                    setFullPhoto(fullPhoto || photo);
                    changeRegion(url);
                  }}
                  onRestore={() => {
                    if (fullPhoto) {
                      changeRegion(fullPhoto);
                      setFullPhoto('');
                    }
                  }}
                />
              </details>
              {fullPhoto && <p role="status">仅识别上方选区。重新框选可恢复整张照片。</p>}
              <p className="field-hint">点击下方「识别并整理题目」后，图片才会发送给 AI。</p>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  setPhoto('');
                  setFullPhoto('');
                  setPhotoName('');
                  setPhotoError('');
                  setProblem(null);
                  setGuidance(null);
                  setConfirmed(false);
                }}
              >
                移除照片
              </button>
            </div>
          )}
          <button
            className="btn primary"
            disabled={busy || (!text.trim() && !photo)}
            onClick={() => void run('recognize')}
          >
            识别并整理题目
          </button>
          {error && !problem && (
            <p role="alert" className="field-error">
              {error} 已选择的图片和文字会保留，可直接重新识别。
            </p>
          )}
          {problem && (
            <>
              <h2>2 · 核对题目</h2>
              {!!problem.supplements?.length && (
                <div className="study-guidance">
                  <h3>AI 对照题图补充的条件</h3>
                  <p>以下条件已加入下方已知条件；请核对图像依据，错误时可直接编辑。</p>
                  <ul>
                    {problem.supplements.map((a, i) => (
                      <li key={i}>
                        <strong>{a.text}</strong>
                        <br />
                        {a.evidence}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <p>
                请对照原题修改识别结果，尤其是点名、符号和分问；仅在图中给出的条件可手动补充。AI
                整理结果尚未经数学验证。
              </p>
              <label className="field">
                <span>完整题干</span>
                <textarea
                  rows={7}
                  value={problem.text}
                  maxLength={10000}
                  disabled={busy}
                  onChange={(e) => edit({ ...problem, text: e.target.value })}
                />
              </label>
              <label className="field">
                <span>已知条件（每行一项）</span>
                <textarea
                  rows={5}
                  value={problem.conditions.join('\n')}
                  disabled={busy}
                  onChange={(e) => edit({ ...problem, conditions: e.target.value.split('\n') })}
                />
              </label>
              <label className="field">
                <span>分问（每行一问，可增删；修改会清空各问作答）</span>
                <textarea
                  rows={4}
                  value={problem.questions.join('\n')}
                  disabled={busy}
                  onChange={(e) => {
                    edit({ ...problem, questions: e.target.value.split('\n') });
                    setAnswers({});
                    setSelected(0);
                  }}
                />
              </label>
              <label className="field">
                <span>待核对项（解决后删除对应行）</span>
                <textarea
                  value={problem.uncertainties.join('\n')}
                  disabled={busy}
                  onChange={(e) =>
                    edit({ ...problem, uncertainties: e.target.value.split('\n').filter(Boolean) })
                  }
                />
              </label>
              {invalidProblem && <p role="alert">请补全题干和分问，删除空行，最多填写 15 问。</p>}
              {physics && problem.diagram?.length ? (
                <details>
                  <summary>对照图示标注（{problem.diagram.length} 项）</summary>
                  {problem.diagram.map((item, i) => (
                    <p key={i}>
                      {item.source === 'uncertain' ? '待核对：' : ''}
                      {item.claim} · {item.evidence}
                    </p>
                  ))}
                </details>
              ) : null}
              {problem.uncertainties.length > 0 && (
                <div role="note">
                  <strong>需要核对</strong>
                  <ul>
                    {problem.uncertainties.map((u, i) => (
                      <li key={i}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy || invalidProblem}
                  onChange={(e) => {
                    setConfirmed(e.target.checked);
                    setGuidance(null);
                  }}
                />{' '}
                我已核对题干、条件与分问，已修正或明确标注不确定项
              </label>
              {confirmed && (
                <StudyKnowledgeLinks
                  problem={problem}
                  subject={subject}
                  disabled={busy}
                  initial={
                    restored && restored.problem === problem ? restored.knowledge : undefined
                  }
                  onLocate={locateKnowledge}
                />
              )}
            </>
          )}
        </section>
        <section className="panel study-stack">
          <h2>3 · 分步探索</h2>

          {!problem ? (
            <p>
              导入题目后，这里会根据分问生成学习入口。支持证明、计算、选择和开放问题的文字指导。
            </p>
          ) : (
            <>
              <div className="study-tabs">
                {problem.questions.map((q, i) => (
                  <button
                    key={i}
                    className="btn"
                    aria-pressed={selected === i}
                    disabled={busy}
                    onClick={() => {
                      setSelected(i);
                      setGuidance(null);
                      setFollowup('');
                    }}
                  >
                    第 {i + 1} 问
                  </button>
                ))}
              </div>
              <h3>{problem.questions[selected]}</h3>
              <label className="field">
                <span>我的思路与已完成步骤</span>
                <textarea
                  rows={8}
                  maxLength={12000}
                  value={answers[selected] || ''}
                  disabled={busy}
                  onChange={(e) => {
                    setAnswers({ ...answers, [selected]: e.target.value });
                    setGuidance(null);
                  }}
                />
              </label>
              <label className="field">
                <span>我想追问（可选）</span>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={followup}
                  disabled={busy}
                  onChange={(e) => setFollowup(e.target.value)}
                  placeholder={
                    physics
                      ? '例如：这一步为什么可以用动量守恒？'
                      : '例如：为什么可以作这条辅助线？'
                  }
                />
              </label>
              <button
                className="btn primary"
                disabled={busy || !confirmed}
                onClick={() => void run('hint')}
              >
                给我一个下一步提示
              </button>
              {!confirmed && <p>先在左侧核对并确认题目。</p>}
              {!resume && !guidance && physics && confirmed && (
                <PhysicsVisualizeButton rememberStudy={rememberStudy} />
              )}
              {!resume && !guidance && !physics && isSpatialStudyProblem(problem) && (
                <div>
                  <button className="btn" type="button" disabled>
                    AI 可视化 · 前往几何实验室
                  </button>
                  <p className="field-hint">
                    先核对题目并点击「给我一个下一步提示」，提示成功返回后即可进入本题的三维可视化。
                  </p>
                </div>
              )}
              {guidance && (
                <div className="study-guidance" aria-live="polite">
                  <h3>下一步</h3>
                  <MathText>{guidance.hint}</MathText>
                  {resume ? null : physics ? (
                    <PhysicsVisualizeButton rememberStudy={rememberStudy} />
                  ) : isSpatialStudyProblem(problem) ? (
                    <VisualizeButton
                      photo={photo || undefined}
                      problem={problem}
                      hint={guidance.hint}
                      question={selected}
                      progress={answers[selected] || ''}
                      rememberStudy={rememberStudy}
                    />
                  ) : null}
                  <h3>试着想一想</h3>
                  <MathText>{guidance.check}</MathText>
                  {guidance.limitations.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                </div>
              )}
            </>
          )}
          <p className="field-hint">
            {physics
              ? '物理仿真基于预设模板物体与力学引擎生成，支持接入本地 SAPIEN + Viser 三维视口；AI 提示可能出错，请结合原题核对。'
              : '三维探索按受支持模板生成，不支持的题目保留文字学习；AI 提示可能出错，请结合原题核对。'}
          </p>
          {!physics && problem && confirmed && (
            <DiagramRedraw
              key={problem.text}
              text={problem.text}
              photo={photo || undefined}
              initial={redrawn?.diagram}
              disabled={busy}
              onBusyChange={setBusy}
              onApply={(diagram, photo) => setRedrawn({ diagram, photo })}
              onRestore={photo ? () => setRedrawn(null) : undefined}
            />
          )}
          {physics && problem && confirmed && (
            <PhysicsDrawing problem={problem} photo={photo || undefined} apply={setCroppedPhoto} />
          )}
          {physics && problem && confirmed && photo && (
            <FigureCrop
              box={problem.figureBox}
              photo={photo}
              disabled={busy}
              onApply={setCroppedPhoto}
              onRestore={() => setCroppedPhoto('')}
            />
          )}
          {croppedPhoto && problem && confirmed && (
            <div>
              <p role="status">已选用下图作为复核配图。</p>
              <button type="button" className="btn" onClick={() => setCroppedPhoto('')}>
                取消选用
              </button>
              <Image
                src={croppedPhoto}
                alt="当前已应用的题图"
                width={600}
                height={400}
                unoptimized
                style={{ width: '100%', height: 'auto' }}
              />
            </div>
          )}
          {problem && confirmed && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                sessionStorage.setItem(
                  'zhixu-upload-review',
                  JSON.stringify({
                    ...problem,
                    subject,
                    photo: (physics ? croppedPhoto : redrawn?.photo) || photo || undefined,
                    originalPhoto: photo || undefined,
                    editableDiagram: redrawn?.diagram,
                  }),
                );
                router.push('/practice/candidates' + (physics ? '?subject=PHYSICS' : ''));
              }}
            >
              自动标注并进入题库复核
            </button>
          )}
          {busy && <p role="status">正在识别题目或复核图示，请稍候…</p>}
          {error && problem && <p role="alert">{error}</p>}
        </section>
      </div>
    </>
  );
}
