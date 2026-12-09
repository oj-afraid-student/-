'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { useSession } from '@/features/auth/session';
import { ancestors, type GraphNode } from '@/features/knowledge-map/graph-model';
import { GraphWorkspace } from '@/features/knowledge-map/knowledge-map';
import { classroomApi } from '@/shared/api/classroom-api';
import { ApiClientError, errorMessage } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import type { Subject } from '@/shared/contracts';
import type { MemberKnowledgeGraph } from '@/shared/contracts/member-graph';
import { EmptyState, ErrorState, LoadingState, MathText, PageHead } from '@/shared/ui/common';
import '@/features/knowledge-map/knowledge-map.css';
import './member-graph.css';

const subjects = [
  ['MATH', '数学'],
  ['PHYSICS', '物理'],
] as const;
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const isCustom = (id: string) => id.startsWith('custom:');

export function MemberGraphView({
  id,
  studentId,
  initialSubject,
}: {
  id: string;
  studentId?: string;
  initialSubject: Subject;
}) {
  const [subject, setSubject] = useState(initialSubject);
  const [dirty, setDirty] = useState(false);
  const back = studentId
    ? `/teacher/classes/${encodeURIComponent(id)}#classroom-members`
    : '/classrooms';
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function confirmLeave() {
    return !dirty || window.confirm('当前修改尚未保存。要放弃修改吗？');
  }

  function switchSubject(next: Subject) {
    if (next === subject || !confirmLeave()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('subject', next);
    url.searchParams.delete('node');
    window.history.replaceState(null, '', url);
    setDirty(false);
    setSubject(next);
  }

  function returnToClass(event: MouseEvent<HTMLAnchorElement>) {
    if (!confirmLeave()) event.preventDefault();
  }

  return (
    <>
      <div className="member-graph-navigation">
        <Link href={back} className="btn small" onClick={returnToClass}>
          ← {studentId ? '返回班级成员' : '返回我的班级'}
        </Link>
        <div className="member-graph-subjects" role="group" aria-label="图谱学科">
          {subjects.map(([value, text]) => (
            <button
              type="button"
              className={`btn small ${subject === value ? 'primary' : ''}`}
              key={value}
              aria-pressed={subject === value}
              onClick={() => switchSubject(value)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      <GraphResource
        key={subject}
        id={id}
        studentId={studentId}
        subject={subject}
        onDirtyChange={setDirty}
      />
    </>
  );
}

function GraphResource({
  id,
  studentId,
  subject,
  onDirtyChange,
}: {
  id: string;
  studentId?: string;
  subject: Subject;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const load = useCallback(
    (signal: AbortSignal) => classroomApi.memberGraph(id, subject, signal, studentId),
    [id, studentId, subject],
  );
  const { data, loading, error, retry } = useResource(load);
  if (loading) return <LoadingState text="正在读取个人知识图谱…" />;
  if (error) return <ErrorState message={error} retry={retry} />;
  if (!data?.nodes.length) return <EmptyState title="该学科的知识图谱尚未准备好" />;
  return (
    <MemberGraph
      id={id}
      studentId={studentId}
      initial={data}
      onDirtyChange={onDirtyChange}
      reload={retry}
    />
  );
}

function MemberGraph({
  id,
  studentId,
  initial,
  onDirtyChange,
  reload,
}: {
  id: string;
  studentId?: string;
  initial: MemberKnowledgeGraph;
  onDirtyChange: (dirty: boolean) => void;
  reload: () => void;
}) {
  const { expire } = useSession();
  const [saved, setSaved] = useState(initial);
  const [nodes, setNodes] = useState(initial.nodes);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(false);
  const dirty = nodes !== saved.nodes;

  function update(next: GraphNode[]) {
    setNodes(next);
    onDirtyChange(next !== saved.nodes);
    setMessage('');
  }

  function change(id: string, patch: Pick<Partial<GraphNode>, 'label' | 'parentId'>) {
    update(nodes.map((node) => (node.id === id ? { ...node, ...patch } : node)));
  }

  function add(parentId: string, select: (id: string) => void) {
    const id = 'custom:' + crypto.randomUUID();
    update([...nodes, { id, label: '新知识节点', parentId, kind: 'group' }]);
    select(id);
  }

  function remove(node: GraphNode, select: (id: string) => void) {
    if (!node.parentId || !isCustom(node.id) || nodes.some((child) => child.parentId === node.id))
      return;
    update(nodes.filter((item) => item.id !== node.id));
    select(node.parentId);
  }

  function cancel() {
    update(saved.nodes);
    setEditing(false);
    setError('');
    setConflict(false);
  }

  async function save() {
    if (!studentId || saving) return;
    setSaving(true);
    setError('');
    setConflict(false);
    try {
      const next = await classroomApi.saveMemberGraph(id, studentId, {
        subject: saved.subject,
        expectedRevision: saved.revision,
        nodes: nodes.map(({ id, label, parentId }) => ({ id, label, parentId })),
      });
      setSaved(next);
      setNodes(next.nodes);
      onDirtyChange(false);
      setEditing(false);
      setMessage('个人知识图谱已保存。');
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      setConflict(error instanceof ApiClientError && error.status === 409);
      setError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHead
        eyebrow={saved.classroomName}
        title={studentId ? `${saved.studentName} 的知识图谱` : '我的班级知识图谱'}
        description={
          studentId
            ? '选择节点查看该学生的累计作答，编辑后保存到本班的个人图谱。'
            : '查看老师为你保存的知识节点和个人作答统计。'
        }
        actions={
          studentId &&
          (editing ? (
            <>
              <button type="button" className="btn" onClick={cancel} disabled={saving}>
                取消编辑
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => void save()}
                disabled={saving || !dirty || conflict || nodes.some((node) => !node.label.trim())}
              >
                {saving ? '正在保存…' : '保存图谱'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setEditing(true);
                setMessage('');
              }}
            >
              编辑图谱
            </button>
          ))
        }
      />
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      {error && (
        <div role="alert" className="notice error">
          {error}{' '}
          {conflict && (
            <button
              type="button"
              className="btn small"
              onClick={() => {
                if (window.confirm('重新加载会放弃当前未保存的修改。继续吗？')) {
                  onDirtyChange(false);
                  reload();
                }
              }}
            >
              加载最新图谱
            </button>
          )}
        </div>
      )}
      {studentId && saved.needsReview && (
        <p role="status" className="notice amber">
          正式目录已有更新，请核对节点和上级关系后保存。
        </p>
      )}
      <GraphWorkspace
        key={saved.subject}
        data={{ nodes, placeholder: false }}
        initialQuery=""
        subject={saved.subject}
        personalPanel={(focus, select) => {
          const related = nodes.filter((node) => node.parentId === focus.id);
          const options =
            editing && focus.parentId
              ? nodes.filter((node) => !ancestors(nodes, node.id).some(({ id }) => id === focus.id))
              : [];
          const stats =
            focus.kind === 'point' && focus.code ? saved.knowledgeProgress[focus.code] : null;
          return (
            <section className="km-questions member-graph-panel" aria-label="个人知识节点">
              <h3>当前节点</h3>
              <p className="member-graph-node-title">{focus.label || '未命名节点'}</p>
              {editing && (
                <fieldset className="member-graph-fields" disabled={saving}>
                  <legend>编辑节点</legend>
                  <label className="field">
                    <span>节点名称</span>
                    <input
                      value={focus.label}
                      maxLength={60}
                      required
                      onChange={(event) => change(focus.id, { label: event.target.value })}
                    />
                  </label>
                  {focus.parentId && (
                    <label className="field">
                      <span>上级节点</span>
                      <select
                        value={focus.parentId}
                        onChange={(event) => change(focus.id, { parentId: event.target.value })}
                      >
                        {options.map((node) => (
                          <option key={node.id} value={node.id}>
                            {node.label || '未命名节点'}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="member-graph-edit-actions">
                    <button
                      type="button"
                      className="btn small"
                      disabled={nodes.length >= 200}
                      onClick={() => add(focus.id, select)}
                    >
                      新增下级节点
                    </button>
                    {isCustom(focus.id) && (
                      <button
                        type="button"
                        className="btn small classroom-danger"
                        disabled={related.length > 0}
                        onClick={() => remove(focus, select)}
                      >
                        删除节点
                      </button>
                    )}
                  </div>
                  {isCustom(focus.id) && related.length > 0 && (
                    <p className="field-hint">移走下级节点后可删除。</p>
                  )}
                </fieldset>
              )}
              {stats && (
                <dl className="member-graph-stats">
                  <div>
                    <dt>已作答</dt>
                    <dd>{stats.attemptCount} 次</dd>
                  </div>
                  <div>
                    <dt>已判错</dt>
                    <dd>{stats.gradedCount - stats.correctCount} 次</dd>
                  </div>
                  <div>
                    <dt>正确率</dt>
                    <dd>{stats.accuracy === null ? '暂无判定' : percent.format(stats.accuracy)}</dd>
                  </div>
                </dl>
              )}
              {focus.summary && <MathText>{focus.summary}</MathText>}
              {focus.paragraphs?.map((paragraph, index) => (
                <MathText key={index}>{paragraph}</MathText>
              ))}
              {focus.detailHref && (
                <Link href={focus.detailHref} className="text-link">
                  查看知识详情
                </Link>
              )}
              {related.length > 0 && (
                <div className="member-graph-children" aria-label="下级节点">
                  {related.map((node) => (
                    <button
                      type="button"
                      className="btn small"
                      key={node.id}
                      onClick={() => select(node.id)}
                    >
                      {node.label || '未命名节点'}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        }}
      />
    </>
  );
}
