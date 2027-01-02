'use client';
import { useState } from 'react';
import { notifyAccountChange } from './session';
import { loginDestination } from '@/shared/api/client';
import { clearStudyReturns } from '@/features/study/study-return';
export function SwitchIdentity({
  mode,
  children,
  question,
}: {
  mode: 'ADMIN' | 'STUDENT' | 'TEACHER';
  children: React.ReactNode;
  question?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function change() {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/v1/auth/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode),
      });
      const body = await r.json();
      if (!r.ok || body.data?.role !== mode) {
        setError(body.error?.message || '切换失败，请重新登录。');
        setBusy(false);
        return;
      }
      clearStudyReturns();
      notifyAccountChange();
      window.location.replace(
        mode === 'STUDENT' && question
          ? '/practice/edit?id=' + encodeURIComponent(question)
          : loginDestination(null, mode),
      );
    } catch {
      setBusy(false);
      setError('连接失败，请重试。');
    }
  }
  return (
    <>
      <button type="button" disabled={busy} className="btn" onClick={change}>
        {busy ? '正在切换…' : children}
      </button>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
