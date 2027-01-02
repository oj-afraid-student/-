'use client';
import { useEffect, useState } from 'react';
import { RequireUser, useSession, notifyAccountChange } from '@/features/auth/session';
import { SwitchIdentity } from '@/features/auth/preview';
import { loginDestination } from '@/shared/api/client';
import './admin.css';
import { Overview } from './overview';
export default function Admin() {
  return (
    <RequireUser>
      <Desk />
    </RequireUser>
  );
}
function Desk() {
  const { user, api } = useSession();
  const [error, setError] = useState('');
  useEffect(() => {
    if (user && user.role !== 'ADMIN' && !user.adminPreview)
      window.location.replace(loginDestination(null, user.role));
  }, [user]);
  if (!user || (user.role !== 'ADMIN' && !user.adminPreview)) return null;
  async function logout() {
    try {
      await api.logout();
      notifyAccountChange();
      window.location.replace('/login');
    } catch {
      setError('退出失败，请重试。');
    }
  }
  return (
    <main className="zx-admin">
      <header>
        <strong>知序　/　管理员工作台</strong>
        <span>{user.username}</span>
        <button className="btn" onClick={logout}>
          退出登录
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <section>
        {user.role === 'ADMIN' ? (
          <Overview />
        ) : (
          <SwitchIdentity mode="ADMIN">返回管理员工作台</SwitchIdentity>
        )}
        <div className="zx-experience">
          <small>高一 · 数理体验班</small>
          <h1>选择体验身份</h1>
          <p>两端共用一个体验班级。可以先用教师身份发布任务，再切换到学生端完成作答。</p>
          <div className="zx-choices">
            {(['STUDENT', 'TEACHER'] as const).map((mode, i) => (
              <article key={mode}>
                <svg
                  viewBox="0 0 100 86"
                  width="94"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinejoin="round"
                >
                  <path
                    fill="currentColor"
                    opacity=".12"
                    d={i ? 'M12 14H88V62H12Z' : 'M50 6L92 30L50 54L8 30Z'}
                  />
                  <path
                    d={
                      i
                        ? 'M12 14H88V62H12ZM50 62V76M30 76H70M25 48L42 33L54 43L74 24'
                        : 'M50 6L92 30L50 54L8 30ZM21 38V59L50 77L79 59V38M92 30V62'
                    }
                  />
                </svg>
                <h2>{i ? '教师端' : '学生端'}</h2>
                <p>
                  {i
                    ? '管理班级、布置任务、复核答案，查看学生画像与知识图谱。'
                    : '探索知识图谱、拍照学题、进行仿真实验，完成班级任务。'}
                </p>
                <SwitchIdentity mode={mode}>{i ? '进入教师端' : '进入学生端'}　→</SwitchIdentity>
              </article>
            ))}
          </div>
          <p>使用专用体验账号，操作会保存。切换身份将同步到本浏览器的其他标签页。</p>
        </div>
      </section>
    </main>
  );
}
