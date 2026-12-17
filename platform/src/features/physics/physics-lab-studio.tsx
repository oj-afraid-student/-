'use client';

import { truckModel, type Truck } from './truck';
import { TruckView } from './truck-view';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SimulationTask } from '../study/simulation-task';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import type { StudyProblem } from '@/shared/study-contract';
import { studyReturnHref } from '@/shared/api/knowledge-tags';
import { preparePhoto } from '@/shared/prepare-photo';
import { errorMessage, request } from '@/shared/api/client';
import { AI_REQUEST_TIMEOUT_MS } from '@/shared/api/timeouts';
import {
  usesVerticalTelemetry,
  applyPhysicsParameters,
  type PhysicsSceneSpec,
  type SimulationResult,
} from './scene-spec';
import { PHYSICS_STUDIO_EXAMPLES, physicsStudioExample } from './studio-examples';
import { runWebSimulation } from './web-simulator';
import { PhysicsCharts } from './physics-charts';
import './physics-lab.css';

const PhysicsCanvas = dynamic(() => import('./physics-canvas'), {
  ssr: false,
  loading: () => <div className="physics-empty-stage">正在载入三维仿真画布…</div>,
});

class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="physics-empty-stage" role="alert">
        三维画布暂不可用，请检查浏览器 WebGL 支持；左侧参数与右侧曲线仍可交互。
      </div>
    ) : (
      this.props.children
    );
  }
}

// Cancellation of opposite momenta can leave a small negative round-off error.
const signedReading = (value: number) => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);

const frontPlayback = (spec?: PhysicsSceneSpec) =>
  [
    'flight_arc_impact',
    'arc_transfer',
    'string_pendulum',
    'spring_cart_arc',
    'return_belt',
    'wall_board',
    'arc_plank_spring',
  ].includes(spec?.mechanism?.kind ?? '');
const initialSpeed = (spec?: PhysicsSceneSpec) =>
  spec?.mechanism?.kind === 'arc_transfer' ||
  spec?.mechanism?.kind === 'spring_cart_arc' ||
  spec?.mechanism?.kind === 'flight_arc_impact'
    ? 0.25
    : frontPlayback(spec)
      ? 0.5
      : 1;
const emptyProblem: StudyProblem = {
  title: '我的物理题',
  text: '',
  conditions: [],
  questions: ['分析受力、运动与动量变化过程'],
  uncertainties: [],
};

export interface PhysicsSceneApiResponse {
  spec: PhysicsSceneSpec;
  source: 'ai' | 'template';
  verification: string;
  recognizedText: string;
  simulation: SimulationResult;
}

interface SimulateApiResponse {
  spec: PhysicsSceneSpec;
  simulation: SimulationResult;
}

function indexAtTime(frames: SimulationResult['frames'], t: number) {
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && t - frames[lo - 1].t < frames[lo].t - t ? lo - 1 : lo;
}

export function PhysicsLabStudio({
  initialProblem,
  initialPhoto,
  studyContext,
  example,
}: {
  initialProblem?: StudyProblem;
  initialPhoto?: string;
  studyContext?: {
    question: number;
    progress: string;
    hint: string;
    returnId?: string;
    simulation?: SimulationTask;
  };
  example?: string;
}) {
  const preset = useMemo(
    () => (!initialProblem ? physicsStudioExample(example ?? 'collision') : null),
    [initialProblem, example],
  );

  const [localTask] = useState(() => new SimulationTask());
  const task = studyContext?.simulation ?? localTask;
  useEffect(() => () => localTask.cancel(), [localTask]);
  const [problem, setProblem] = useState<StudyProblem>(
    initialProblem ?? preset?.problem ?? emptyProblem,
  );
  const [photo, setPhoto] = useState(initialPhoto ?? '');
  const [photoName, setPhotoName] = useState(initialPhoto ? '带入的题图' : '');

  const [baseSpec, setBaseSpec] = useState<PhysicsSceneSpec>(
    preset?.spec ?? physicsStudioExample('collision').spec,
  );
  const [activeSpec, setActiveSpec] = useState<PhysicsSceneSpec>(
    preset?.spec ?? physicsStudioExample('collision').spec,
  );
  const [paramValues, setParamValues] = useState<Record<string, number>>(() =>
    Object.fromEntries((preset?.spec.parameters ?? []).map((p) => [p.id, p.value])),
  );
  const [simulation, setSimulation] = useState<SimulationResult>(() =>
    runWebSimulation(preset?.spec ?? physicsStudioExample('collision').spec),
  );

  const [viewMode, setViewMode] = useState<'web' | 'viser'>('web');

  const [cameraPreset, setCameraPreset] = useState<'iso' | 'front' | 'top'>(
    frontPlayback(preset?.spec) ? 'front' : 'iso',
  );
  const [showVectors, setShowVectors] = useState(true);
  const [showTrails, setShowTrails] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(initialSpeed(preset?.spec));
  function selectPlayback(spec: PhysicsSceneSpec) {
    if (frontPlayback(spec)) {
      setCameraPreset('front');
      setSpeed(initialSpeed(spec));
    } else if (frontPlayback(activeSpec)) {
      setCameraPreset('iso');
      setSpeed(1);
    }
  }
  const [frameIndex, setFrameIndex] = useState(0);
  const clockTime = useRef(0);
  function seek(t: number) {
    clockTime.current = t;
    setFrameIndex(indexAtTime(simulation.frames, t));
  }

  const [exampleId, setExampleId] = useState(preset?.id ?? '');
  const [truck, setTruck] = useState<Truck | null>(null);
  const [sceneReady, setSceneReady] = useState(Boolean(preset));
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [status, setStatus] = useState(
    initialProblem
      ? '正在根据题目自动构建物理仿真场景…'
      : '已载入经典力学模板，可调节参数或导入物理题图',
  );
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const simAbort = useRef<AbortController | null>(null);
  const didInit = useRef(false);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      simAbort.current?.abort();
    };
  }, []);

  // Playback timer for built-in Three.js & telemetry charts
  useEffect(() => {
    if (!playing || simulation.frames.length <= 1) return;
    const frames = simulation.frames;
    const duration = frames[frames.length - 1].t;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const t = (clockTime.current + ((now - previous) * speed) / 1000) % duration;
      previous = now;
      clockTime.current = t;
      setFrameIndex(indexAtTime(frames, t));
    }, 20);
    return () => window.clearInterval(timer);
  }, [playing, simulation.frames, activeSpec.dt, speed]);

  async function syncSimulation(specToRun: PhysicsSceneSpec, overrides?: Record<string, number>) {
    simAbort.current?.abort();
    const ctrl = new AbortController();
    simAbort.current = ctrl;
    let applied: PhysicsSceneSpec;
    try {
      applied = overrides ? applyPhysicsParameters(specToRun, overrides) : specToRun;
    } catch (error) {
      setError(error instanceof Error ? error.message : '这组参数无法按给定顺序碰撞。');
      setParamValues(Object.fromEntries(activeSpec.parameters.map((p) => [p.id, p.value])));
      return;
    }
    setError('');

    // Analytic scenes run in the same solver on both sides. Update all frames
    // atomically so a previous Viser view never masks a new set of parameters.
    if (applied.mechanism) {
      const local = runWebSimulation(applied);
      setActiveSpec(applied);
      setParamValues(Object.fromEntries(applied.parameters.map((p) => [p.id, p.value])));
      setSimulation(local);
      setViewMode('web');
      clockTime.current = 0;
      setFrameIndex(0);
      setStatus(local.engineNote);
      return;
    }

    setActiveSpec(applied);
    clockTime.current = 0;
    setFrameIndex(0);

    try {
      const res = await request<SimulateApiResponse>('/api/v1', '/physics/simulate', {
        method: 'POST',
        body: { spec: applied },
        signal: ctrl.signal,
        timeoutMs: 12000,
      });
      if (ctrl.signal.aborted) return;
      setActiveSpec(res.spec);
      setParamValues(Object.fromEntries(res.spec.parameters.map((p) => [p.id, p.value])));
      setSimulation(res.simulation);
      if (res.simulation.engine === 'sapien+viser' && res.simulation.viserUrl) {
        setViewMode('viser');
      } else setViewMode('web');
      setStatus(res.simulation.engineNote);
    } catch {
      if (ctrl.signal.aborted) return;
      const local = runWebSimulation(applied);
      setSimulation(local);
      setStatus(local.engineNote);
    }
  }

  async function generateFromProblem(
    targetProblem: StudyProblem,
    targetPhoto?: string,
    resume = false,
  ) {
    simAbort.current?.abort();
    // Edits and new uploads already clear sceneReady. Retain the working
    // simulation while retrying the same problem, even if the request fails.
    const retry =
      sceneReady && !exampleId && targetProblem === problem && (targetPhoto ?? '') === photo;
    setBusy(true);
    setTruck(null);
    setSceneReady(retry);
    setPlaying(false);
    setError('');
    setStatus('AI 正在按题图建立物体、受力和运动阶段…');
    try {
      const job =
        resume && task.current
          ? task.current
          : task.start({ problem: targetProblem, photo: targetPhoto }, async (signal) => {
              const truck = truckModel(targetProblem.text);
              if (truck) return { subject: 'PHYSICS', truck };
              return {
                subject: 'PHYSICS',
                scene: await request<PhysicsSceneApiResponse>('/api/v1', '/ai/physics-scene', {
                  method: 'POST',
                  body: {
                    problem: targetProblem,
                    ...(targetPhoto ? { photo: targetPhoto } : {}),
                  },
                  signal,
                  timeoutMs: AI_REQUEST_TIMEOUT_MS * 3,
                }),
              };
            });
      if (resume) {
        targetProblem = job.input.problem;
        targetPhoto = job.input.photo;
        setProblem(targetProblem);
        setPhoto(targetPhoto ?? '');
      }
      const output = await job.promise;
      if (job.controller.signal.aborted || output.subject !== 'PHYSICS') return;
      if ('truck' in output) {
        setTruck(output.truck);
        setExampleId('');
        setStatus('已根据题干生成滑动、碰撞与制动过程。');
        return;
      }
      const res = output.scene;
      if (targetPhoto && !targetProblem.text.trim())
        setProblem({ ...targetProblem, text: res.recognizedText, title: res.spec.title });
      setExampleId('');
      setViewMode('web');
      setSceneReady(true);
      selectPlayback(res.spec);
      setBaseSpec(res.spec);
      setActiveSpec(res.spec);
      setParamValues(Object.fromEntries(res.spec.parameters.map((p) => [p.id, p.value])));
      setSimulation(res.simulation);
      clockTime.current = 0;
      setFrameIndex(0);
      setPlaying(true);
      if (res.simulation.engine === 'sapien+viser' && res.simulation.viserUrl) {
        setViewMode('viser');
      }
      setStatus(`${res.verification}（${res.simulation.engineNote}）`);
    } catch (e) {
      setError(errorMessage(e));
      setStatus(
        retry ? '重新生成失败，保留上次成功的仿真。' : '本次仿真未生成，题图和题干已保留。',
      );
    } finally {
      setBusy(false);
    }
  }

  // Initial load: if coming from /physics/study, generate AI physics scene; otherwise sync preset to SAPIEN+Viser if online
  useEffect(() => {
    if (didInit.current) return;
    const timer = window.setTimeout(() => {
      didInit.current = true;
      if (initialProblem) {
        void generateFromProblem(initialProblem, initialPhoto, true);
      } else if (preset) {
        void syncSimulation(preset.spec);
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUpload(file: File) {
    setPhotoBusy(true);
    setError('');
    try {
      const dataUrl = await preparePhoto(file);
      setPhoto(dataUrl);
      setPhotoName(file.name);
      setTruck(null);
      setSceneReady(false);
      setPlaying(false);
      setExampleId('');
      setProblem({ ...emptyProblem });
      setStatus('物理题图已就绪，点击「识别并生成物理仿真」开始构建场景');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  function handleSelectPreset(id: string) {
    setTruck(null);
    const next = physicsStudioExample(id);
    setSceneReady(true);
    setExampleId(next.id);
    setProblem(next.problem);
    setPhoto('');
    setPhotoName('');
    selectPlayback(next.spec);
    setBaseSpec(next.spec);
    const nextParams = Object.fromEntries(next.spec.parameters.map((p) => [p.id, p.value]));
    setParamValues(nextParams);
    setError('');
    setPlaying(true);
    void syncSimulation(next.spec);
  }

  function handleParamChange(paramId: string, value: number) {
    const next = { ...paramValues, [paramId]: value };
    setParamValues(next);
    void syncSimulation(
      activeSpec.mechanism?.kind === 'line_impacts' ? activeSpec : baseSpec,
      next,
    );
  }

  const currentFrame =
    simulation.frames[Math.min(frameIndex, Math.max(0, simulation.frames.length - 1))];
  const maxTime =
    simulation.frames.length > 0
      ? simulation.frames[simulation.frames.length - 1].t
      : activeSpec.duration;

  const vertical = usesVerticalTelemetry(activeSpec);
  const axis = vertical ? 'y' : 'x';
  const collisions = simulation.events.filter(
    (ev) => ev.beforeT !== undefined || /碰撞|触地|反弹/.test(ev.label),
  );
  const event =
    collisions.find((ev) => ev.t >= (currentFrame?.t ?? 0) - 0.00001) ?? collisions.at(-1);
  const isBefore = event?.beforeT !== undefined && currentFrame?.t === event.beforeT;
  const isAfter = event?.afterT !== undefined && currentFrame?.t === event.afterT;
  const preFrame =
    event?.beforeT !== undefined
      ? simulation.frames[indexAtTime(simulation.frames, event.beforeT)]
      : null;
  const postFrame =
    event?.afterT !== undefined
      ? simulation.frames[indexAtTime(simulation.frames, event.afterT)]
      : null;
  const deltaKe = preFrame && postFrame ? postFrame.totalKe - preFrame.totalKe : null;
  function seekImpact(after: boolean) {
    if (!event) return;
    setPlaying(false);
    seek(
      after ? (event.afterT ?? event.t) : (event.beforeT ?? Math.max(0, event.t - activeSpec.dt)),
    );
  }
  const returnHref = studyContext?.returnId
    ? studyReturnHref(studyContext.returnId, 'PHYSICS')
    : '/physics/study';

  return (
    <div ref={rootRef} className="physics-studio-shell" data-theme="geometry">
      <header className="physics-topbar">
        <div className="physics-topbar-group">
          <Link className="btn small" href={returnHref}>
            {busy && studyContext?.simulation ? '← 返回原题，后台继续' : '← 拍照学题'}
          </Link>
          <strong className="physics-brand-title">物理仿真实验室</strong>
          <span
            className={`physics-engine-badge ${simulation.engine === 'sapien+viser' ? 'live' : 'fallback'}`}
          >
            {truck
              ? '分段运动模型'
              : simulation.engine === 'sapien+viser'
                ? 'SAPIEN + Viser 实时引擎'
                : '内置 Three.js 引擎'}
          </span>
        </div>

        <div className="physics-topbar-group">
          <label className="physics-preset-select">
            <span>预设实验</span>
            <select
              value={exampleId}
              disabled={busy || photoBusy}
              onChange={(e) => handleSelectPreset(e.target.value)}
            >
              {!exampleId && <option value="">当前题目</option>}
              {PHYSICS_STUDIO_EXAMPLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleUpload(f);
            }}
          />
          <button
            type="button"
            className="btn small"
            disabled={busy || photoBusy}
            onClick={() => fileRef.current?.click()}
          >
            上传物理题图
          </button>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              if (!document.fullscreenElement) void rootRef.current?.requestFullscreen?.();
              else void document.exitFullscreen?.();
            }}
          >
            {fullscreen ? '退出全屏' : '全屏'}
          </button>
        </div>
      </header>

      <div className="physics-workspace">
        {/* Left panel: Problem + Parameters + Conservation Notes */}
        <aside className="physics-sidebar">
          <section className="physics-card">
            <h3>实验题目</h3>
            {photo && (
              <div className="physics-photo-box">
                <Image
                  src={photo}
                  alt={photoName || '物理题图'}
                  width={320}
                  height={200}
                  unoptimized
                  className="physics-photo-img"
                />
              </div>
            )}
            <label className="field">
              <span>题干描述</span>
              <textarea
                rows={4}
                value={problem.text}
                disabled={busy}
                placeholder="输入物理题干，或点击顶部「上传物理题图」…"
                onChange={(e) => {
                  setTruck(null);
                  setSceneReady(false);
                  setPlaying(false);
                  setError('');
                  setExampleId('');
                  setStatus('题干已更新，可以生成仿真。');
                  setProblem({ ...emptyProblem, text: e.target.value });
                }}
              />
            </label>
            <button
              type="button"
              className="btn primary"
              disabled={busy || photoBusy || (!problem.text.trim() && !photo)}
              onClick={() => void generateFromProblem(problem, photo || undefined)}
            >
              {busy ? '正在构建物理场景…' : '识别并生成物理仿真'}
            </button>
            {status && (
              <p className="physics-status-text" role="status">
                {status}
              </p>
            )}
            {error && (sceneReady || busy) && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            {studyContext?.hint && (
              <div className="physics-hint-box">
                <strong>来自学题页的第一阶段提示</strong>
                <p>{studyContext.hint}</p>
              </div>
            )}
          </section>

          {sceneReady && (
            <section className="physics-card">
              <h3>实验参数</h3>
              {!!activeSpec.symbols?.length && (
                <p className="field-hint">
                  符号题使用示例数值。调节同一个字母会同步更新所有相关物理量。
                </p>
              )}
              {activeSpec.parameters.length === 0 ? (
                <p className="field-hint">当前场景暂无可调滑块。</p>
              ) : (
                <div className="physics-param-list">
                  {activeSpec.parameters.map((param) => {
                    const val = paramValues[param.id] ?? param.value;
                    return (
                      <label key={param.id} className="physics-param-row">
                        <div className="physics-param-head">
                          <span>{param.label}</span>
                          <output>
                            {Number(val.toFixed(5))} {param.unit}
                          </output>
                        </div>
                        <input
                          type="range"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={val}
                          onChange={(e) => handleParamChange(param.id, Number(e.target.value))}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {sceneReady && activeSpec.conservationNotes.length > 0 && (
            <section className="physics-card">
              <h3>物理规律</h3>
              <ul className="physics-notes">
                {activeSpec.conservationNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        {/* Center stage: Viser iframe OR Built-in Three.js 3D viewport */}
        {truck ? (
          <TruckView model={truck} />
        ) : !sceneReady ? (
          <main className="physics-stage">
            {!busy && error ? (
              <div className="physics-generation-error" role="alert">
                <strong>未能生成仿真</strong>
                <p>{error}</p>
                <button
                  className="btn"
                  type="button"
                  disabled={photoBusy || (!problem.text.trim() && !photo)}
                  onClick={() => void generateFromProblem(problem, photo || undefined)}
                >
                  重新生成
                </button>
              </div>
            ) : (
              <div className="physics-empty-stage" role="status">
                {busy ? '正在为本题生成仿真…' : '点击「识别并生成物理仿真」查看本题的运动过程'}
              </div>
            )}
          </main>
        ) : (
          <>
            <main className="physics-stage">
              <div className="physics-stage-toolbar">
                <h2>仿真视图</h2>
                <details className="physics-engine-settings">
                  <summary>渲染设置</summary>{' '}
                  <div className="physics-stage-tabs">
                    <button
                      type="button"
                      className={`btn small ${viewMode === 'viser' ? 'primary' : ''}`}
                      disabled={!simulation.viserUrl}
                      onClick={() => setViewMode('viser')}
                    >
                      Viser 3D 视口 (SAPIEN)
                    </button>
                    <button
                      type="button"
                      className={`btn small ${viewMode === 'web' ? 'primary' : ''}`}
                      onClick={() => setViewMode('web')}
                    >
                      内置 Three.js 视口
                    </button>
                    {simulation.viserUrl && (
                      <a
                        className="btn small"
                        href={simulation.viserUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        新窗口打开 Viser ↗
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn small"
                      disabled={busy || Boolean(activeSpec.mechanism)}
                      onClick={() => void syncSimulation(baseSpec, paramValues)}
                    >
                      {simulation.viserUrl ? '重新同步到 Viser' : '检测本地 Viser 服务'}
                    </button>
                  </div>
                </details>
                {viewMode === 'web' && (
                  <div className="physics-stage-tabs">
                    <button
                      type="button"
                      className={`btn small ${cameraPreset === 'front' ? 'primary' : ''}`}
                      onClick={() => setCameraPreset('front')}
                    >
                      正视
                    </button>
                    <button
                      type="button"
                      className={`btn small ${cameraPreset === 'iso' ? 'primary' : ''}`}
                      onClick={() => setCameraPreset('iso')}
                    >
                      等轴测
                    </button>
                    <button
                      type="button"
                      className={`btn small ${cameraPreset === 'top' ? 'primary' : ''}`}
                      onClick={() => setCameraPreset('top')}
                    >
                      俯视
                    </button>
                  </div>
                )}
              </div>

              <div className="physics-viewport">
                <div className="physics-hud">
                  <span>
                    {activeSpec.partial ? '仅生成前段 · ' : ''}
                    {playing ? '播放中' : '已暂停'}
                  </span>
                  <h3>{activeSpec.title}</h3>
                  <output>
                    {(currentFrame?.t ?? 0).toFixed(2)} <small>s</small>
                  </output>
                </div>
                {activeSpec.preview ? (
                  <div className="physics-motion-assumptions" role="status">
                    <strong>演示说明</strong> {activeSpec.preview}
                  </div>
                ) : (
                  [
                    'flight_arc_impact',
                    'arc_transfer',
                    'string_pendulum',
                    'motion_stages',
                    'spring_cart_arc',
                    'arc_plank_spring',
                    'wall_board',
                    'return_belt',
                    'incline_spring_impact',
                    'vertical_spring_impact',
                    'spring_bumper',
                    'force_program',
                  ].includes(activeSpec.mechanism?.kind ?? '') &&
                  activeSpec.summary && (
                    <div className="physics-motion-assumptions">
                      <strong>演示假设</strong> {activeSpec.summary}
                    </div>
                  )
                )}
                {viewMode === 'viser' && simulation.viserUrl ? (
                  <iframe
                    src={simulation.viserUrl}
                    title="Viser 物理仿真三维视口"
                    className="physics-viser-frame"
                    allow="fullscreen"
                  />
                ) : (
                  <CanvasBoundary>
                    <PhysicsCanvas
                      spec={activeSpec}
                      frames={simulation.frames}
                      frameIndex={frameIndex}
                      cameraPreset={cameraPreset}
                      showVectors={showVectors}
                      showTrails={showTrails}
                      showLabels={showLabels}
                    />
                  </CanvasBoundary>
                )}
              </div>

              {event && (
                <div className="physics-impact-inspector">
                  <div>
                    <span>碰撞观察</span>
                    <strong>{event.label}</strong>
                    {deltaKe !== null && (
                      <small>ΔEₖ {(Math.abs(deltaKe) < 0.005 ? 0 : deltaKe).toFixed(2)} J</small>
                    )}
                  </div>
                  <div className="physics-step-pair">
                    <button type="button" aria-pressed={isBefore} onClick={() => seekImpact(false)}>
                      ← 碰前
                    </button>
                    <button type="button" aria-pressed={isAfter} onClick={() => seekImpact(true)}>
                      碰后 →
                    </button>
                  </div>
                </div>
              )}
              {/* Playback controls bar */}
              <div className="physics-playback-bar">
                <button
                  type="button"
                  className="btn small primary"
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? '暂停' : '播放'}
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    clockTime.current = 0;
                    setFrameIndex(0);
                    setPlaying(true);
                  }}
                >
                  重置
                </button>
                <input
                  type="range"
                  className="physics-scrubber"
                  aria-label="实验时间轴"
                  min={0}
                  max={Math.max(0, simulation.frames.length - 1)}
                  value={frameIndex}
                  onChange={(e) => {
                    setPlaying(false);
                    seek(simulation.frames[Number(e.target.value)].t);
                  }}
                />
                <output className="physics-time-readout">
                  t = {(currentFrame?.t ?? 0).toFixed(2)} / {maxTime.toFixed(2)} s
                </output>
                <select
                  aria-label="播放倍速"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                >
                  <option value={0.25}>0.25×</option>
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1.0×</option>
                  <option value={2}>2.0×</option>
                </select>
                {viewMode === 'web' && (
                  <>
                    <label className="physics-toggle">
                      <input
                        type="checkbox"
                        checked={showVectors}
                        onChange={(e) => setShowVectors(e.target.checked)}
                      />
                      速度矢量
                    </label>
                    <label className="physics-toggle">
                      <input
                        type="checkbox"
                        checked={showTrails}
                        onChange={(e) => setShowTrails(e.target.checked)}
                      />
                      运动轨迹
                    </label>
                    <label className="physics-toggle">
                      <input
                        type="checkbox"
                        checked={showLabels}
                        onChange={(e) => setShowLabels(e.target.checked)}
                      />
                      标签
                    </label>
                  </>
                )}
              </div>
            </main>

            {/* Right panel: Telemetry + Charts + Collision Events */}
            <aside className="physics-telemetry">
              <section className="physics-card">
                <h3>实时力学读数 (t = {(currentFrame?.t ?? 0).toFixed(2)} s)</h3>
                {currentFrame && (
                  <>
                    <div className="physics-kpi-grid">
                      <div className="physics-kpi">
                        <span>
                          系统总动量 P<sub>{axis}</sub>
                        </span>
                        <strong>
                          {signedReading(
                            vertical ? currentFrame.totalMomentumY : currentFrame.totalMomentumX,
                          )}{' '}
                          kg·m/s
                        </strong>
                      </div>
                      <div className="physics-kpi">
                        <span>系统总动能 E_k</span>
                        <strong>{currentFrame.totalKe.toFixed(2)} J</strong>
                      </div>
                      <div className="physics-kpi">
                        <span>重力势能 E_p</span>
                        <strong>{currentFrame.totalPe.toFixed(2)} J</strong>
                      </div>
                      {currentFrame.springPe !== undefined && (
                        <div className="physics-kpi">
                          <span>弹性势能</span>
                          <strong>{currentFrame.springPe.toFixed(2)} J</strong>
                        </div>
                      )}
                      {currentFrame.frictionHeat !== undefined && (
                        <div className="physics-kpi">
                          <span>摩擦生热 Q</span>
                          <strong>{currentFrame.frictionHeat.toFixed(2)} J</strong>
                        </div>
                      )}
                      {(activeSpec.mechanism?.kind === 'arc_transfer' ||
                        activeSpec.mechanism?.kind === 'spring_cart_arc' ||
                        activeSpec.mechanism?.kind === 'flight_arc_impact') && (
                        <div className="physics-kpi">
                          <span>B 对圆轨道的压力</span>
                          <strong>
                            {currentFrame.trackNormal === undefined
                              ? '未上弧'
                              : currentFrame.trackNormal.toFixed(2) + ' N'}
                          </strong>
                        </div>
                      )}
                      {currentFrame.springLocked !== undefined && (
                        <div className="physics-kpi">
                          <span>平衡位置锁扣</span>
                          <strong>{currentFrame.springLocked ? '已锁定' : '已释放'}</strong>
                        </div>
                      )}
                      <div className="physics-kpi">
                        <span>机械能 E_总</span>
                        <strong>
                          {(
                            currentFrame.totalKe +
                            currentFrame.totalPe +
                            (currentFrame.springPe ?? 0)
                          ).toFixed(2)}{' '}
                          J
                        </strong>
                      </div>
                    </div>

                    <div className="physics-body-table">
                      {Object.values(currentFrame.bodies)
                        .filter((b) => b.mass > 0 && b.kind !== 'conveyor')
                        .map((b) => (
                          <div key={b.id} className="physics-body-row">
                            <strong>{b.label}</strong>
                            <span>
                              v = ({signedReading(b.vel[0])}, {signedReading(b.vel[1])}) m/s
                            </span>
                            <span>
                              p<sub>{axis}</sub> ={' '}
                              {signedReading(vertical ? b.momentumY : b.momentumX)} · E_k ={' '}
                              {b.ke.toFixed(2)} J
                            </span>
                          </div>
                        ))}
                    </div>
                  </>
                )}
              </section>

              <section className="physics-card">
                <h3>运动与动量图像（点击定位时刻）</h3>
                <PhysicsCharts
                  events={simulation.events}
                  spec={activeSpec}
                  frames={simulation.frames}
                  currentTime={currentFrame?.t ?? 0}
                  onSeek={(t) => {
                    setPlaying(false);
                    seek(t);
                  }}
                />
              </section>

              {simulation.events.length > 0 && (
                <section className="physics-card">
                  <h3>关键物理事件</h3>
                  <ul className="physics-events">
                    {simulation.events.map((ev, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          className="physics-event-btn"
                          onClick={() => {
                            setPlaying(false);
                            seek(ev.t);
                          }}
                        >
                          <code>{ev.t.toFixed(2)}s</code> {ev.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
