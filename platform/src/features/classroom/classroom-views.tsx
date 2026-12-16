'use client';

import Link from 'next/link';
import { useCallback, useState, type FormEvent } from 'react';
import { useSession } from '@/features/auth/session';
import { classroomApi } from '@/shared/api/classroom-api';
import { ApiClientError, errorMessage } from '@/shared/api/client';
import { useResource } from '@/shared/api/use-resource';
import { EmptyState, ErrorState, LoadingState, PageHead } from '@/shared/ui/common';
import { Icon } from '@/shared/ui/icons';

const classroomDate = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Shanghai',
});
export function dateLabel(value: string) {
  return classroomDate.format(new Date(value));
}

function ClassroomForm({ joining = false, onSaved }: { joining?: boolean; onSaved: () => void }) {
  const { expire } = useSession();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const label = joining ? '班级码' : '班级名称';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    const input = value.trim();
    if (joining ? !/^[A-Fa-f0-9]{12}$/.test(input) : !input) {
      setError(joining ? '请输入教师提供的 12 位班级码。' : '请输入班级名称。');
      return;
    }
    setBusy(true);
    try {
      const result = joining ? await classroomApi.join(input) : await classroomApi.create(input);
      setMessage(joining ? `已加入「${result.name}」。` : `已创建「${result.name}」。`);
      setValue('');
      onSaved();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel classroom-form">
      <h2>{joining ? '加入班级' : '创建班级'}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <label className="field">
          <span>{label}</span>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={joining ? 12 : 60}
            placeholder={joining ? '输入 12 位班级码' : '例如：高二（3）班'}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            required
          />
        </label>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? '正在保存…' : joining ? '确认加入' : '创建班级'}
          <Icon name="arrow" />
        </button>
      </form>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
    </section>
  );
}

export function TeacherClassroomsView() {
  const { data, loading, error, retry } = useResource(classroomApi.listTeacher);
  return (
    <>
      <PageHead
        eyebrow="教学管理"
        title="班级工作台"
        description="管理班级成员，查看任务完成进度与知识点作答情况。"
      />
      <div className="classroom-workbench">
        <div className="classroom-stack">
          <h2 className="classroom-list-title">我管理的班级</h2>
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} retry={retry} />
          ) : data?.length ? (
            <ul className="classroom-cards">
              {data.map((item) => (
                <li key={item.id}>
                  <Link className="panel classroom-card" href={`/teacher/classes/${item.id}`}>
                    <span className="classroom-card-icon">
                      <Icon name="book" />
                    </span>
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.memberCount} 名学生</small>
                    </span>
                    <Icon name="arrow" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="还没有班级">创建班级后，把班级码发给学生即可邀请加入。</EmptyState>
          )}
        </div>
        <ClassroomForm onSaved={retry} />
      </div>
    </>
  );
}

export function StudentClassroomsView() {
  const { developmentFixtures } = useSession();
  if (developmentFixtures) {
    return (
      <EmptyState title="班级功能需要正式账号">
        关闭本地样例模式并连接数据库后，即可使用班级码加入。
      </EmptyState>
    );
  }
  return <StudentClassrooms />;
}

function StudentClassrooms() {
  const { data, loading, error, retry } = useResource(classroomApi.listStudent);
  return (
    <>
      <PageHead
        eyebrow="学习空间"
        title="我的班级"
        description="输入教师提供的班级码，加入对应班级。"
      />
      <div className="classroom-workbench">
        <div className="classroom-stack">
          <h2 className="classroom-list-title">已加入的班级</h2>
          <Link className="btn primary" href="/tasks">
            查看班级任务
          </Link>
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} retry={retry} />
          ) : data?.length ? (
            <ul className="classroom-cards">
              {data.map((item) => (
                <li className="panel classroom-card student-classroom-card" key={item.id}>
                  <span className="classroom-card-icon">
                    <Icon name="book" />
                  </span>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{item.memberCount} 名学生</small>
                  </span>
                  <Link
                    className="btn small"
                    href={`/classrooms/${item.id}/knowledge-map`}
                    aria-label={`查看班级知识图谱：${item.name}`}
                  >
                    个人知识图谱
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="还没有加入班级">向任课教师获取班级码。</EmptyState>
          )}
        </div>
        <ClassroomForm joining onSaved={retry} />
      </div>
    </>
  );
}

export function TeacherClassroomView({ id }: { id: string }) {
  const { expire } = useSession();
  const loader = useCallback((signal: AbortSignal) => classroomApi.detail(id, signal), [id]);
  const { data, loading, error, retry } = useResource(loader);
  const [copyMessage, setCopyMessage] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removalError, setRemovalError] = useState('');
  const [removalMessage, setRemovalMessage] = useState('');

  async function remove(idToRemove: string, username: string) {
    if (removing) return;
    setRemoving(true);
    setRemovalError('');
    setRemovalMessage('');
    try {
      await classroomApi.remove(id, idToRemove);
      setConfirm(null);
      setRemovalMessage(`已移除 ${username}。`);
      retry();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) expire();
      setRemovalError(errorMessage(error));
    } finally {
      setRemoving(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopyMessage('已复制班级码。');
    } catch {
      setCopyMessage('可以选中班级码后手动复制。');
    }
  }

  return (
    <>
      <Link className="classroom-back" href="/teacher">
        ← 返回班级工作台
      </Link>
      <PageHead
        eyebrow="班级管理"
        title={data?.classroom.name ?? '班级详情'}
        description="通过班级码邀请学生。在已发布任务中查看完成情况。"
        actions={
          data && (
            <Link
              className="btn primary"
              href={`/teacher/classes/${encodeURIComponent(id)}/progress`}
            >
              查看班级画像
            </Link>
          )
        }
      />
      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} retry={retry} />
      ) : (
        data && (
          <div className="classroom-stack">
            <div className="classroom-detail-top">
              <section className="panel classroom-invite">
                <h2>班级码</h2>
                <p className="muted">学生可在「我的班级」输入班级码加入。</p>
                <div className="classroom-code-row">
                  <code>{data.classroom.joinCode}</code>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => void copyCode(data.classroom.joinCode)}
                  >
                    复制
                  </button>
                </div>
                {copyMessage && (
                  <p className="field-hint" role="status">
                    {copyMessage}
                  </p>
                )}
              </section>
              <section className="panel classroom-members-total">
                <h2>班级人数</h2>
                <p>
                  <strong>{data.classroom.memberCount}</strong> 名学生
                </p>
              </section>
            </div>
            <section className="panel" id="classroom-members">
              <h2>班级成员</h2>
              {removalError && (
                <p className="notice error" role="alert">
                  {removalError}
                </p>
              )}
              {removalMessage && (
                <p className="notice" role="status">
                  {removalMessage}
                </p>
              )}
              {data.members.length ? (
                <div className="classroom-table-wrap">
                  <table className="classroom-table">
                    <thead>
                      <tr>
                        <th scope="col">用户名</th>
                        <th scope="col">加入日期</th>
                        <th scope="col">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.members.map((member) => (
                        <tr key={member.studentId}>
                          <th scope="row">{member.username}</th>
                          <td>{dateLabel(member.joinedAt)}</td>
                          <td>
                            <div className="classroom-member-actions">
                              <Link
                                className="btn small"
                                href={`/teacher/classes/${id}/members/${member.studentId}/progress`}
                                aria-label={`查看个人画像：${member.username}`}
                              >
                                查看个人画像
                              </Link>
                              <Link
                                className="btn small"
                                href={`/teacher/classes/${id}/members/${member.studentId}/knowledge-map`}
                                aria-label={`查看知识图谱：${member.username}`}
                              >
                                查看知识图谱
                              </Link>
                              {confirm === member.studentId ? (
                                <div className="classroom-confirm">
                                  <span>确认移除？</span>
                                  <button
                                    className="btn small classroom-danger"
                                    type="button"
                                    aria-label={`确认移除 ${member.username}`}
                                    disabled={removing}
                                    onClick={() => void remove(member.studentId, member.username)}
                                  >
                                    确认
                                  </button>
                                  <button
                                    className="btn small"
                                    type="button"
                                    disabled={removing}
                                    onClick={() => setConfirm(null)}
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className="btn small classroom-danger"
                                  type="button"
                                  aria-label={`移除 ${member.username}`}
                                  disabled={removing}
                                  onClick={() => {
                                    setRemovalError('');
                                    setConfirm(member.studentId);
                                  }}
                                >
                                  移除
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">还没有学生加入。</p>
              )}
            </section>
            <section className="panel">
              <h2>已发布任务</h2>
              <Link className="btn primary" href={`/teacher/classes/${id}/prepare`}>
                备题与发布任务
              </Link>
              {data.tasks.length ? (
                <ul className="classroom-tasks">
                  {data.tasks.map((task) => (
                    <li key={task.id}>
                      <Link href={`/teacher/classes/${id}/tasks/${task.id}`}>
                        <span>
                          <strong>{task.title}</strong>
                          <small>发布于 {dateLabel(task.publishedAt)}</small>
                        </span>
                        <span>
                          查看学情 <Icon name="arrow" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">当前没有已发布任务。任务发布后，可在这里查看班级学情。</p>
              )}
            </section>
          </div>
        )
      )}
    </>
  );
}
