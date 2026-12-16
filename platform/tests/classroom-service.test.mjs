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
const { getClassroomProgress } = await import('../src/server/classroom/class-progress.ts');
const { buildClassroomProgress } = await import('../src/server/progress/model.ts');
const { getStudentProgress } = await import('../src/server/progress/service.ts');
const { getTaskStudentSubmission } = await import('../src/server/classroom/student-submission.ts');
const { createPractice, getPractice, submitPractice } =
  await import('../src/server/practice/service.ts');

const { questionBank, saveDraft, readDraft, publishTask, startTask, studentTasks } =
  await import('../src/server/classroom/tasks.ts');
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('班级薄弱点按已判定样本和正确率筛选，并优先列出正确率最低的知识点', () => {
  const answers = {
    lowest: [
      ['a', false],
      ['a', false],
      ['b', false],
    ],
    moreEvidence: [
      ['a', false],
      ['a', true],
      ['b', false],
      ['b', false],
      ['b', true],
      ['a', false],
    ],
    lessEvidence: [
      ['a', true],
      ['a', false],
      ['b', false],
      ['b', null],
    ],
    exactly60: [
      ['a', true],
      ['a', true],
      ['a', true],
      ['b', false],
      ['b', false],
    ],
    tooFew: [
      ['a', false],
      ['b', false],
      ['b', null],
    ],
    oneGradedStudent: [
      ['a', false],
      ['a', false],
      ['a', false],
      ['b', null],
    ],
    pendingOnly: [
      ['a', null],
      ['b', null],
    ],
    unattempted: [],
  };
  const units = [{ id: 'unit', title: '样例单元', knowledgeIds: Object.keys(answers) }];
  const attempts = Object.entries(answers).flatMap(([key, rows]) =>
    rows.map(([studentId, isCorrect], index) => ({
      studentId,
      submissionId: key + index,
      questionId: key,
      knowledgeIds: [key],
      isCorrect,
    })),
  );
  const profile = buildClassroomProgress(units, attempts);
  assert.equal(profile.participatingCount, 2);
  assert.equal(profile.eligiblePointCount, 4);
  assert.deepEqual(
    profile.weakPoints.map(({ id }) => id),
    ['lowest', 'moreEvidence', 'lessEvidence'],
  );
  assert.deepEqual(
    profile.weakPoints.map(({ gradedStudentCount, accuracy }) => [gradedStudentCount, accuracy]),
    [
      [2, 0],
      [2, 1 / 3],
      [2, 1 / 3],
    ],
  );
  const pending = profile.points.find(({ id }) => id === 'pendingOnly');
  assert.equal(pending.studentCount, 2);
  assert.equal(pending.gradedStudentCount, 0);
  assert.equal(pending.accuracy, null);
});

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

  for (const migration of [
    '001_initial',
    '002_practice_v2',
    '003_classroom_workspace',
    '004_task_drafts',
  ]) {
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
  await assert.rejects(questionBank(scored), { status: 403 });
  assert.equal((await questionBank(teacher)).length, 2);
  const saved = await saveDraft(teacher, classroom.id, null, {
    title: '空间位置关系练习',
    versionIds: versions,
  });
  const task = saved.id;
  await assert.rejects(getClassroomTaskReport(teacher, classroom.id, task), { status: 404 });
  await assert.rejects(startTask(scored, task), { status: 404 });
  await assert.rejects(readDraft(otherTeacher, classroom.id, task), { status: 404 });
  await assert.rejects(
    saveDraft(scored, classroom.id, null, { title: '越权', versionIds: versions }),
    { status: 403 },
  );
  await assert.rejects(
    publishTask(teacher, classroom.id, task, { revision: 1, confirmed: false }),
    { status: 400 },
  );
  const edited = await saveDraft(teacher, classroom.id, task, {
    title: '空间位置关系练习',
    versionIds: versions,
    revision: 1,
  });
  await assert.rejects(publishTask(teacher, classroom.id, task, { revision: 1, confirmed: true }), {
    status: 409,
  });
  await publishTask(teacher, classroom.id, task, { revision: edited.revision, confirmed: true });
  await publishTask(teacher, classroom.id, task, { revision: edited.revision, confirmed: true });
  await assert.rejects(
    saveDraft(teacher, classroom.id, task, {
      title: '修改已发布',
      versionIds: versions,
      revision: 2,
    }),
    { status: 409 },
  );
  assert.equal((await studentTasks(scored)).length, 1);
  const outsider = await account('outsider', 'STUDENT');
  await joinClassroom(outsider, { joinCode: classroom.joinCode });
  await assert.rejects(startTask(outsider, task), { status: 404 });
  await removeClassroomMember(teacher, classroom.id, { studentId: outsider.id });
  // Update the bank AFTER publication: the task must still use its old version.
  const original = bank.find((x) => x.question.id === 'Q01');
  await db.query(
    'INSERT INTO question_version(question_key,version,public_question,reference_answer,grading,source,is_published) VALUES($1,2,$2,$3,$4,$5,true)',
    [
      'Q01',
      { ...original.question, version: 2, title: '修订版' },
      original.reference,
      original.grading,
      original.source,
    ],
  );
  const reportWithoutSubmissions = await getClassroomTaskReport(teacher, classroom.id, task);
  assert.equal(reportWithoutSubmissions.counts.averageScore, null);
  assert.ok(reportWithoutSubmissions.knowledgePoints.every((point) => point.accuracy === null));

  for (const [student, answer, blank, expectedStatus] of [
    [scored, 'C', '2', 'GRADED'],
    [pending, 'A', '待人工核对', 'PENDING_REVIEW'],
  ]) {
    const started = await startTask(student, task);
    assert.deepEqual(await startTask(student, task), started);
    const practice = await getPractice(student.id, started.id);
    assert.equal(practice.items[0].question.version, 1);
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
    const retry = await submitPractice(student.id, practice.id, {
      answers: practice.items.map((item) => ({
        practiceItemId: item.id,
        answer:
          item.question.id === 'Q01'
            ? { type: 'SINGLE_CHOICE', selectedOptionId: answer }
            : { type: 'FILL_BLANK', blanks: [{ blankId: 'b1', values: [blank] }] },
      })),
    });
    assert.equal(retry.created, false);
    assert.equal(retry.data.submissionId, result.data.submissionId);
    assert.equal(result.data.gradingStatus, expectedStatus);
    const detail = await getTaskStudentSubmission(teacher, classroom.id, task, student.id);
    assert.equal(detail.student.username, student.username);
    assert.equal(detail.result.id, result.data.submissionId);
    assert.equal(detail.result.gradingStatus, expectedStatus);
    assert.equal(detail.result.items[0].question.version, 1);
    assert.equal(detail.result.items[0].answer.selectedOptionId, answer);
    assert.equal(detail.result.items[1].answer.blanks[0].values[0], blank);
    await assert.rejects(getTaskStudentSubmission(student, classroom.id, task, student.id), {
      status: 403,
    });
    await assert.rejects(getTaskStudentSubmission(otherTeacher, classroom.id, task, student.id), {
      status: 404,
    });
    await assert.rejects(getTaskStudentSubmission(otherTeacher, otherClass.id, task, student.id), {
      status: 404,
    });
  }

  await assert.rejects(getTaskStudentSubmission(teacher, classroom.id, task, missing.id), {
    status: 404,
  });
  await assert.rejects(getTaskStudentSubmission(teacher, classroom.id, task, outsider.id), {
    status: 404,
  });
  await assert.rejects(getTaskStudentSubmission(teacher, classroom.id, 'bad-id', scored.id), {
    status: 404,
  });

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

  await joinClassroom(missing, { joinCode: classroom.joinCode });
  const extra = await createPractice(scored.id, { mode: 'EXPLICIT', questionIds: ['Q01'] });
  await submitPractice(scored.id, extra.id, {
    answers: [
      {
        practiceItemId: extra.items[0].id,
        answer: { type: 'SINGLE_CHOICE', selectedOptionId: 'A' },
      },
    ],
  });
  const aggregate = () => getClassroomProgress(teacher, classroom.id, 'MATH');
  const math = await aggregate();
  assert.equal(math.classroomName, classroom.name);
  assert.equal(math.memberCount, 3);
  assert.equal(math.participatingCount, 2);
  assert.equal(math.submissionCount, 3);
  assert.deepEqual(math.overall, {
    attemptCount: 5,
    gradedCount: 4,
    correctCount: 2,
    accuracy: 0.5,
  });
  assert.equal(math.points.find(({ id }) => id === 'G1-01').studentCount, 2);
  assert.deepEqual(
    math.weakPoints.map(({ id, accuracy, gradedStudentCount }) => [
      id,
      accuracy,
      gradedStudentCount,
    ]),
    [['G1-01', 0.5, 2]],
  );
  assert.ok(math.points.every((point) => !('latestSubmissionId' in point)));
  const physics = await getClassroomProgress(teacher, classroom.id, 'PHYSICS');
  assert.equal(physics.memberCount, 3);
  assert.equal(physics.participatingCount, 0);
  assert.equal(physics.overall.accuracy, null);
  const empty = await getClassroomProgress(otherTeacher, otherClass.id, 'MATH');
  assert.equal(empty.memberCount, 0);
  assert.equal(empty.submissionCount, 0);
  await assert.rejects(getClassroomProgress(scored, classroom.id, 'MATH'), { status: 403 });
  await assert.rejects(getClassroomProgress(otherTeacher, classroom.id, 'MATH'), { status: 404 });

  await removeClassroomMember(teacher, classroom.id, { studentId: scored.id });
  const afterRemoval = await aggregate();
  assert.equal(afterRemoval.memberCount, 2);
  assert.equal(afterRemoval.participatingCount, 1);
  assert.equal(afterRemoval.submissionCount, 1);
  assert.deepEqual(afterRemoval.weakPoints, []);
  assert.deepEqual(afterRemoval.overall, {
    attemptCount: 2,
    gradedCount: 1,
    correctCount: 0,
    accuracy: 0,
  });
});
