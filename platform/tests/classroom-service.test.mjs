import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const {
  createClassroom,
  getClassroomDetail,
  getClassroomMemberProgress,
  getClassroomTaskReport,
  joinClassroom,
  listStudentClassrooms,
  listTeacherClassrooms,
  removeClassroomMember,
} = await import('../src/server/classroom/service.ts');
const { getStudentProgress } = await import('../src/server/progress/service.ts');
const { createPractice, submitPractice } = await import('../src/server/practice/service.ts');

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('班级和学生画像按权限隔离，真实提交统计遵循发布快照', async (t) => {
  const db = new PGlite();
  const previousUrl = process.env.DATABASE_URL;
  t.after(async () => {
    delete globalThis.zhixuPool;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    await db.close();
  });
  process.env.DATABASE_URL = 'postgresql://test-only';
  globalThis.zhixuPool = { connect: async () => ({ query: db.query.bind(db), release() {} }) };

  for (const migration of ['001_initial', '002_practice_v2', '003_classroom_workspace']) {
    await db.exec(await read(`db/migrations/${migration}.sql`));
  }
  async function account(username, role) {
    const {
      rows: [{ id }],
    } = await db.query(
      "INSERT INTO app_user (username, password_hash) VALUES ($1, 'test') RETURNING id",
      [username],
    );
    return { id, username, role };
  }
  const teacher = await account('teacher_one', 'TEACHER');
  const otherTeacher = await account('teacher_two', 'TEACHER');
  const scored = await account('student_scored', 'STUDENT');
  const pending = await account('student_pending', 'STUDENT');
  const missing = await account('student_missing', 'STUDENT');

  const classroom = await createClassroom(teacher, { name: '  高二（3）班  ' });
  const otherClass = await createClassroom(otherTeacher, { name: '高二（4）班' });
  assert.equal(classroom.name, '高二（3）班');
  assert.match(classroom.joinCode, /^[A-F0-9]{12}$/);
  assert.deepEqual(await listTeacherClassrooms(teacher), [classroom]);
  await assert.rejects(createClassroom(scored, { name: '未授权班级' }), { status: 403 });
  await assert.rejects(getClassroomDetail(scored, classroom.id), { status: 403 });
  await assert.rejects(getClassroomDetail(otherTeacher, classroom.id), { status: 404 });
  await assert.rejects(
    removeClassroomMember(otherTeacher, classroom.id, { studentId: scored.id }),
    { status: 404 },
  );
  await assert.rejects(joinClassroom(teacher, { joinCode: classroom.joinCode }), { status: 403 });
  await assert.rejects(joinClassroom(pending, { joinCode: 'nope' }), { status: 400 });
  const badCode = classroom.joinCode === '000000000000' ? '111111111111' : '000000000000';
  if (badCode !== otherClass.joinCode) {
    await assert.rejects(joinClassroom(pending, { joinCode: badCode }), { status: 404 });
  }
  for (const student of [scored, pending, missing]) {
    assert.deepEqual(await joinClassroom(student, { joinCode: classroom.joinCode.toLowerCase() }), {
      id: classroom.id,
      name: classroom.name,
    });
  }
  await joinClassroom(scored, { joinCode: classroom.joinCode });
  assert.deepEqual(await listStudentClassrooms(scored), [
    { id: classroom.id, name: classroom.name, memberCount: 3 },
  ]);
  const detail = await getClassroomDetail(teacher, classroom.id);
  assert.equal(detail.members.length, 3);
  assert.deepEqual(detail.tasks, []);

  const bank = JSON.parse(await read('fixtures/server/question-bank.json'));
  const keys = ['Q01', 'Q02'];
  await db.query(
    "INSERT INTO knowledge_point (id,title,sort_order,content) VALUES ('SG-01','空间关系',1,$1)",
    [
      {
        sections: [
          { id: 'G1-01', title: '平面基本事实' },
          { id: 'G1-02', title: '空间点线面' },
        ],
      },
    ],
  );
  const versions = [];
  for (const key of keys) {
    const { question, reference, grading, source } = bank.find(
      (entry) => entry.question.id === key,
    );
    const {
      rows: [{ id }],
    } = await db.query(
      `INSERT INTO question_version (question_key, version, public_question, reference_answer, grading, source, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING id`,
      [question.id, question.version, question, reference, grading, source],
    );
    versions.push(id);
  }
  const {
    rows: [{ id: task }],
  } = await db.query(
    "INSERT INTO classroom_task (classroom_id,title) VALUES ($1,'空间位置关系练习') RETURNING id",
    [classroom.id],
  );
  await assert.rejects(getClassroomTaskReport(teacher, classroom.id, task), { status: 404 });
  await db.query(
    'INSERT INTO classroom_task_student (task_id, student_id) SELECT $1, student_id FROM classroom_member WHERE classroom_id = $2',
    [task, classroom.id],
  );
  for (const [index, version] of versions.entries()) {
    await db.query(
      'INSERT INTO classroom_task_question (task_id, position, question_version_id) VALUES ($1,$2,$3)',
      [task, index + 1, version],
    );
  }
  await db.query('UPDATE classroom_task SET published_at = now() WHERE id = $1', [task]);
  const reportWithoutSubmissions = await getClassroomTaskReport(teacher, classroom.id, task);
  assert.equal(reportWithoutSubmissions.counts.averageScore, null);
  assert.ok(reportWithoutSubmissions.knowledgePoints.every((point) => point.accuracy === null));

  for (const [student, answer, blank, expectedStatus] of [
    [scored, 'C', '2', 'GRADED'],
    [pending, 'A', '待人工核对', 'PENDING_REVIEW'],
  ]) {
    const practice = await createPractice(student.id, { mode: 'EXPLICIT', questionIds: keys });
    await db.query(
      'INSERT INTO classroom_task_practice (task_id, student_id, practice_id) VALUES ($1,$2,$3)',
      [task, student.id, practice.id],
    );
    await assert.rejects(
      db.query(
        'INSERT INTO classroom_task_practice (task_id, student_id, practice_id) VALUES ($1,$2,$3)',
        [task, missing.id, practice.id],
      ),
      { code: '23505' },
    );
    const result = await submitPractice(student.id, practice.id, {
      answers: practice.items.map((item) => ({
        practiceItemId: item.id,
        answer:
          item.question.id === 'Q01'
            ? { type: 'SINGLE_CHOICE', selectedOptionId: answer }
            : { type: 'FILL_BLANK', blanks: [{ blankId: 'b1', values: [blank] }] },
      })),
    });
    assert.equal(result.data.gradingStatus, expectedStatus);
  }

  const standalone = await createPractice(scored.id, { mode: 'EXPLICIT', questionIds: keys });
  await assert.rejects(
    db.query(
      'INSERT INTO classroom_task_practice (task_id, student_id, practice_id) VALUES ($1,$2,$3)',
      [task, missing.id, standalone.id],
    ),
    { code: '23503' },
  );
  const ownProgress = await getStudentProgress(scored.id);
  const memberProgress = await getClassroomMemberProgress(teacher, classroom.id, scored.id);
  assert.deepEqual(memberProgress.student, { studentId: scored.id, username: scored.username });
  assert.equal(memberProgress.classroomName, classroom.name);
  assert.equal(memberProgress.progress.submissionCount, 1);
  assert.deepEqual(memberProgress.progress.overall, ownProgress.overall);
  assert.ok(ownProgress.points.some((point) => point.latestSubmissionId));
  assert.deepEqual(
    memberProgress.progress.points,
    ownProgress.points.map((point) => {
      const overview = { ...point };
      delete overview.latestSubmissionId;
      return overview;
    }),
  );
  assert.equal(
    (await getClassroomMemberProgress(teacher, classroom.id, pending.id)).progress.overall.accuracy,
    0,
  );
  assert.equal(
    (await getClassroomMemberProgress(teacher, classroom.id, missing.id)).progress.submissionCount,
    0,
  );
  await assert.rejects(getClassroomMemberProgress(scored, classroom.id, scored.id), {
    status: 403,
  });
  await assert.rejects(getClassroomMemberProgress(otherTeacher, classroom.id, scored.id), {
    status: 404,
  });
  await assert.rejects(getClassroomMemberProgress(otherTeacher, otherClass.id, scored.id), {
    status: 404,
  });

  await removeClassroomMember(teacher, classroom.id, { studentId: missing.id });
  await assert.rejects(getClassroomMemberProgress(teacher, classroom.id, missing.id), {
    status: 404,
  });
  await removeClassroomMember(teacher, classroom.id, { studentId: missing.id });
  assert.deepEqual(await listStudentClassrooms(missing), []);
  assert.equal((await getClassroomDetail(teacher, classroom.id)).classroom.memberCount, 2);
  await assert.rejects(getClassroomTaskReport(scored, classroom.id, task), { status: 403 });
  await assert.rejects(getClassroomTaskReport(otherTeacher, classroom.id, task), { status: 404 });
  await assert.rejects(getClassroomTaskReport(otherTeacher, otherClass.id, task), { status: 404 });

  const report = await getClassroomTaskReport(teacher, classroom.id, task);
  assert.equal(report.questionCount, 2);
  assert.deepEqual(report.counts, {
    expected: 3,
    submitted: 2,
    missing: 1,
    pending: 1,
    scored: 1,
    averageScore: 2,
  });
  assert.deepEqual(
    report.students.map(({ username, status, score }) => [username, status, score]),
    [
      ['student_missing', 'NOT_SUBMITTED', null],
      ['student_pending', 'PENDING_REVIEW', null],
      ['student_scored', 'GRADED', 2],
    ],
  );
  assert.deepEqual(report.knowledgePoints, [
    { id: 'G1-01', title: '平面基本事实', gradedCount: 3, correctCount: 2, accuracy: 2 / 3 },
    { id: 'G1-02', title: '空间点线面', gradedCount: 1, correctCount: 1, accuracy: 1 },
  ]);
});
