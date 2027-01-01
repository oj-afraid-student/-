import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { hashPassword } from '../src/server/auth/password.ts';
import { pathToFileURL } from 'node:url';
export async function provision(db, password) {
  if (!password || password.length < 16 || password.length > 64)
    throw Error('请通过 ZHIXU_ADMIN_PASSWORD 提供 16–64 位密码');
  await db.query('BEGIN');
  try {
    const ids = [];
    for (const name of ['zhixu_admin', 'zx_demo_teacher', 'zx_demo_student']) {
      const hash = await hashPassword(ids.length ? randomBytes(32).toString('hex') : password);
      const r = await db.query(
        'INSERT INTO app_user(username,password_hash) VALUES ($1,$2) RETURNING id',
        [name, hash],
      );
      ids.push(r.rows[0].id);
    }
    const room = await db.query(
      'INSERT INTO classroom(teacher_id,name,join_code) VALUES ($1,$2,$3) RETURNING id',
      [ids[1], '高一 · 数理体验班', randomBytes(6).toString('hex').toUpperCase()],
    );
    await db.query('INSERT INTO classroom_member(classroom_id,student_id) VALUES ($1,$2)', [
      room.rows[0].id,
      ids[2],
    ]);
    await db.query('COMMIT');
    return {
      ZHIXU_ADMIN_IDS: ids[0],
      ZHIXU_PREVIEW_TEACHER_ID: ids[1],
      ZHIXU_PREVIEW_STUDENT_ID: ids[2],
    };
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) throw Error('请配置 DATABASE_URL');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const config = await provision(client, process.env.ZHIXU_ADMIN_PASSWORD);
    for (const [k, v] of Object.entries(config)) console.log(k + '=' + v);
  } finally {
    await client.end();
  }
}
