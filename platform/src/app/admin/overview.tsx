'use client';
import { useState, useEffect } from 'react';
import { MathText } from '@/shared/ui/math-text';
import { SwitchIdentity } from '@/features/auth/preview';
type Summary = {
  users: { username: string; role: string; review: boolean; created_at: string }[];
  rooms: { name: string; teacher: string; members: number; created_at: string }[];
  submitted: number;
  total: number;
  review: boolean;
};
type Item = {
  id: string;
  version: number;
  subject: string;
  title: string;
  stem: string;
  tags: string;
  editable: boolean;
};
const tabs = ['体验入口', '用户管理', '班级管理', '题库管理'];
const date = (s: string) => new Date(s).toLocaleDateString('zh-CN');
export function Overview() {
  const [tab, setTab] = useState(0),
    [query, setQuery] = useState(''),
    [subject, setSubject] = useState(''),
    [page, setPage] = useState(0),
    [version, refresh] = useState(0);
  const [summary, setSummary] = useState<Summary>(),
    [bank, setBank] = useState<Item[]>(),
    [error, setError] = useState('');
  const needBank = tab === 3 && !bank;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch('/api/v1/admin' + (needBank ? '?view=bank' : ''), {
          signal: controller.signal,
          cache: 'no-store',
        });
        const body = await res.json();
        if (!res.ok) throw Error(body.error?.message || '加载失败');
        if (!controller.signal.aborted) {
          if (needBank) setBank(body.data);
          else setSummary(body.data);
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '加载失败');
      }
    }
    void load();
    return () => controller.abort();
  }, [needBank, version]);
  function retry() {
    setError('');
    setBank(undefined);
    refresh((v) => v + 1);
  }
  if (!summary)
    return (
      <p role="status">
        {error || '正在读取平台数据…'}{' '}
        {error && (
          <button className="btn" onClick={retry}>
            重试
          </button>
        )}
      </p>
    );
  const match = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const users = summary.users.filter((u) =>
    match(u.username + u.role + (u.review ? '复核员' : '')),
  );
  const rooms = summary.rooms.filter((r) => match(r.name + r.teacher));
  const questions = (bank ?? []).filter(
    (q) => (!subject || q.subject === subject) && match(q.id + q.title + q.stem + q.tags),
  );
  const count = [0, users.length, rooms.length, questions.length][tab];
  const pages = Math.max(1, Math.ceil(count / 8)),
    current = Math.min(page, pages - 1);
  function slice<T>(rows: T[]) {
    return rows.slice(current * 8, current * 8 + 8);
  }
  return (
    <div className="zx-overview">
      <div className="zx-summary">
        {['注册用户', '班级总数', '已发布题目', '已提交练习'].map((label, i) => (
          <div key={label}>
            {label}
            <b>
              {[summary.users.length, summary.rooms.length, summary.total, summary.submitted][i]}
            </b>
          </div>
        ))}
      </div>
      <div className="zx-tabs">
        {tabs.map((name, i) => (
          <button
            key={name}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i);
              setPage(0);
              setQuery('');
              setSubject('');
              setError('');
            }}
          >
            {name}
          </button>
        ))}
        <button onClick={retry}>刷新数据</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {tab !== 0 && (
        <div className="zx-list">
          <div className="zx-filter">
            <input
              aria-label="搜索"
              placeholder={
                ['', '搜索用户名、角色', '搜索班级、教师', '搜索题号、题干、知识标签'][tab]
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
            {tab === 3 && (
              <select
                value={subject}
                aria-label="学科"
                onChange={(e) => {
                  setSubject(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">全部学科</option>
                <option>数学</option>
                <option>物理</option>
              </select>
            )}
            <span>{needBank ? '读取中…' : '共 ' + count + ' 条'}</span>
          </div>
          {!needBank && !count && <p>没有匹配的记录，请调整筛选条件。</p>}
          {tab === 1 &&
            slice(users).map((u) => (
              <div className="zx-row" key={u.username}>
                <strong>{u.username}</strong>
                <span>
                  {u.role}
                  {u.review ? ' · 复核员' : ''}
                </span>
                <span>注册于 {date(u.created_at)}</span>
              </div>
            ))}
          {tab === 2 &&
            slice(rooms).map((r, i) => (
              <div className="zx-row" key={i}>
                <strong>{r.name}</strong>
                <span>教师 · {r.teacher}</span>
                <span>{r.members} 名学生</span>
                <span>创建于 {date(r.created_at)}</span>
              </div>
            ))}
          {tab === 3 &&
            slice(questions).map((q) => (
              <details key={q.subject + q.id}>
                <summary>
                  {q.subject}　{q.id}　{q.title}　·　V{q.version}
                </summary>
                <MathText>{q.stem}</MathText>
                <p>{q.tags}</p>
                {!q.editable ? (
                  <small>此题源仅支持查看</small>
                ) : summary.review ? (
                  <SwitchIdentity mode="STUDENT" question={q.id}>
                    进入复核编辑 →
                  </SwitchIdentity>
                ) : (
                  <small>体验学生未开通复核权限，仅支持查看</small>
                )}
              </details>
            ))}
          {pages > 1 && (
            <div className="zx-filter">
              <button className="btn" disabled={!current} onClick={() => setPage(current - 1)}>
                上一页
              </button>
              {current + 1} / {pages}
              <button
                className="btn"
                disabled={current + 1 >= pages}
                onClick={() => setPage(current + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
