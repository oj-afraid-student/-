'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useSession } from '@/features/auth/session';
import { errorMessage } from '@/shared/api/client';
import { Icon } from './icons';
import { subjectPath } from '@/shared/subjects';

const navigation = [
  {
    href: '/study',
    text: '拍照学题',
    theme: 'study',
    icon: 'camera',
    hint: '上传题目 · 核对条件 · AI 提示',
  },
  { href: '/learn', text: '知识学习', theme: 'learn', icon: 'book', hint: '概念 · 条件 · 例题' },
  {
    href: '/practice/new',
    text: '自主练习',
    theme: 'practice',
    icon: 'pen',
    hint: '选择题组，逐步推理',
  },
  { href: '/history', text: '练习记录', theme: 'history', icon: 'history', hint: '回顾每一次思考' },
  {
    href: '/progress',
    text: '学习画像',
    theme: 'history',
    icon: 'chart',
    hint: '作答与知识点统计',
  },
  {
    href: '/knowledge-map',
    text: '知识图谱',
    theme: 'graph',
    icon: 'network',
    hint: '探索知识的上下层关系',
  },
  {
    href: '/geometry',
    text: '几何实验室',
    theme: 'geometry',
    icon: 'diamond',
    hint: '折叠 · 构造 · 动态量测',
  },
];
const classroomNav = {
  href: '/classrooms',
  text: '我的班级',
  theme: 'teacher',
  icon: 'book',
  hint: '使用班级码加入',
};
const teacherNav = {
  href: '/teacher',
  text: '班级工作台',
  theme: 'teacher',
  icon: 'book',
  hint: '管理班级 · 查看学情',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, api, setUser, developmentFixtures, warning, recheck } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const authPage = pathname === '/login' || pathname === '/register';
  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api.logout();
      if (user) {
        try {
          for (const key of Object.keys(localStorage))
            if (key.startsWith(`zhixu:draft:v2:${user.id}:`)) localStorage.removeItem(key);
        } catch {
          /* Cookie logout already succeeded. */
        }
      }
      setUser(null);
      router.replace('/login');
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  if (authPage)
    return (
      <>
        {developmentFixtures && (
          <div className="development-banner" role="status">
            开发样例环境 · 数据仅用于本地开发，重启后重置
          </div>
        )}
        {children}
      </>
    );
  const teacher = user?.role === 'TEACHER';
  const subject = pathname.startsWith('/physics/') ? 'PHYSICS' : 'MATH';
  const physics = subject === 'PHYSICS';
  const learningPath = physics ? pathname.slice('/physics'.length) : pathname;
  const switchHref = physics ? '/learn' : '/physics/learn';
  const switchLabel = physics ? '返回数学学习' : '进入物理学习';
  if (pathname === '/geometry' && !teacher) return <>{children}</>;
  if (pathname === '/knowledge-map' && !teacher)
    return (
      <div className="graph-app" data-theme="graph">
        <header className="graph-topbar">
          <Link className="brand" href="/learn">
            <span className="brandmark">知</span>
            <strong>知序</strong>
          </Link>
          <nav aria-label="主要导航">
            <Link href={switchHref}>{switchLabel} →</Link>
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.href === pathname ? 'page' : undefined}
              >
                {item.text}
              </Link>
            ))}
          </nav>
          <div className="graph-user">
            <span className="avatar">{user?.username.slice(0, 1).toUpperCase() ?? '同'}</span>
            <strong>{user?.username}</strong>
            <button
              className="icon-button"
              aria-label="退出登录"
              disabled={busy}
              onClick={() => void logout()}
            >
              <Icon name="exit" />
            </button>
          </div>
        </header>
        {developmentFixtures && (
          <div className="development-banner" role="status">
            开发样例环境 · 账号与练习数据在重启后重置
          </div>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {warning && (
          <p className="notice amber" role="status">
            {warning}
            <button className="btn small" onClick={() => void recheck()}>
              重新确认登录状态
            </button>
          </p>
        )}
        <main className="graph-main" id="main-content">
          {children}
        </main>
      </div>
    );
  const currentPath = learningPath.startsWith('/results')
    ? '/history'
    : learningPath.startsWith('/practice')
      ? '/practice/new'
      : learningPath;
  const items = teacher ? [teacherNav] : [...navigation, classroomNav];
  const current =
    items.find((item) => currentPath === item.href || currentPath.startsWith(item.href + '/')) ??
    (teacher ? teacherNav : navigation[1]);

  return (
    <div className="student-app" data-theme={current.theme}>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      {open && (
        <button className="nav-scrim" aria-label="关闭导航" onClick={() => setOpen(false)} />
      )}
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <Link
          className="brand"
          href={teacher ? '/teacher' : subjectPath(subject, '/learn')}
          onClick={() => setOpen(false)}
        >
          <span className="brandmark">知</span>
          <span>
            <strong>知序</strong>
            <small>{teacher ? '教师工作台' : '让抽象，变得可理解'}</small>
          </span>
        </Link>
        {!teacher && (
          <Link className="btn subject-switch" href={switchHref} onClick={() => setOpen(false)}>
            {switchLabel} <span aria-hidden="true">→</span>
          </Link>
        )}
        <p className="nav-label">
          {teacher ? '教学管理' : physics ? '物理学习空间' : '我的学习空间'}
        </p>
        <nav aria-label="主要导航">
          {items.map((item) => (
            <Link
              key={item.href}
              href={teacher || item === classroomNav ? item.href : subjectPath(subject, item.href)}
              onClick={() => setOpen(false)}
              className={`nav-item ${current === item ? 'active' : ''}`}
              aria-current={current === item ? 'page' : undefined}
            >
              <Icon name={item.icon} />
              <span>
                {physics && item.href === '/geometry' ? '物理实验室' : item.text}
                <small>
                  {physics && ['/study', '/knowledge-map', '/geometry'].includes(item.href)
                    ? '待加入'
                    : item.hint}
                </small>
              </span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!teacher && (
            <div className="sidebar-note">
              <Icon name="diamond" />
              <p>
                从条件出发，
                <br />
                让每一步推理都有依据。
              </p>
            </div>
          )}
          <div className="user-card">
            <span className="avatar">{user?.username.slice(0, 1).toUpperCase() ?? '同'}</span>
            <span>
              <strong>{user?.username ?? '学习者'}</strong>
              <small>{teacher ? '教师' : physics ? '高中物理 · 学生' : '高中数学 · 学生'}</small>
            </span>
            <button
              className="icon-button"
              aria-label="退出登录"
              title="退出登录"
              disabled={busy}
              onClick={() => void logout()}
            >
              <Icon name="exit" />
            </button>
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </aside>
      <div className="shell">
        <header className="topbar">
          <div className="row">
            <button
              className="icon-button mobile-menu"
              aria-label="打开导航"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <Icon name="menu" />
            </button>
            <span className="breadcrumbs">
              {teacher ? '教师端' : '学习空间'} <span>/</span> <b>{current.text}</b>
            </span>
          </div>
          <div className="row">
            <span className="subject-label">
              {teacher ? '教学工作台' : physics ? '物理 · 动量及其守恒定律' : '数学 · 立体几何'}
            </span>
            <span className="tag green">{teacher ? '教师端' : '学生端'}</span>
          </div>
        </header>
        {developmentFixtures && (
          <div className="development-banner" role="status">
            开发样例环境 · 账号、判题与记录使用本地开发服务，重启后重置
          </div>
        )}
        <main id="main-content" className="content">
          {warning && (
            <div className="notice amber" role="status">
              {warning}{' '}
              <button className="btn small" onClick={() => void recheck()}>
                重新确认登录状态
              </button>
            </div>
          )}
          {children}
          <footer className="page-footer">
            <span>知序 · 理解空间，建立联系</span>
            <span>{teacher ? '班级 / 学情' : '学习 / 思考 / 回顾'}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
