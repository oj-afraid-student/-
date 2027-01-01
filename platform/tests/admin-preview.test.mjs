import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const { provision } = await import('../scripts/admin-accounts.mjs');
const { previewIdentity } = await import('../src/server/auth/index.ts');
const { loginUser, sessionUser, logoutUser } = await import('../src/server/auth/service.ts');
test('管理员使用独立师生身份，初始化拒绝覆盖，退出使原会话失效', async (t) => {
  const db = new PGlite();
  const env = { ...process.env };
  t.after(async () => {
    delete globalThis.zhixuPool;
    process.env = env;
    await db.close();
  });
  process.env.DATABASE_URL = 'postgresql://test-only';
  const query = db.query.bind(db);
  globalThis.zhixuPool = { query, connect: async () => ({ query, release() {} }) };
  for (const f of (await readdir('db/migrations')).filter((f) => f.endsWith('.sql')).sort())
    await db.exec(await readFile('db/migrations/' + f, 'utf8'));
  const password = randomUUID();
  Object.assign(process.env, await provision(db, password));
  await assert.rejects(provision(db, randomUUID()), { code: '23505' });
  const { user, token } = await loginUser({ username: 'zhixu_admin', password });
  assert.equal(user.role, 'ADMIN');
  const student = await previewIdentity('STUDENT'),
    teacher = await previewIdentity('TEACHER');
  assert.equal(student.role, 'STUDENT');
  assert.equal(teacher.role, 'TEACHER');
  assert.equal(
    (
      await query(
        'SELECT 1 FROM classroom c JOIN classroom_member m ON m.classroom_id=c.id WHERE teacher_id=$1 AND student_id=$2',
        [teacher.id, student.id],
      )
    ).rows.length,
    1,
  );
  await assert.rejects(previewIdentity(user.id), { status: 400 });
  process.env.ZHIXU_PREVIEW_TEACHER_ID = student.id;
  await assert.rejects(previewIdentity('TEACHER'), { status: 409 });
  await logoutUser(token);
  await assert.rejects(sessionUser(token), { status: 401 });
});
