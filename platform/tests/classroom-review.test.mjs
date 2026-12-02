import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const { reviewTaskAnswer } = await import('../src/server/classroom/review.ts');
const { createClassroom, joinClassroom, getClassroomTaskReport } =
  await import('../src/server/classroom/service.ts');
const { saveDraft, publishTask, startTask } = await import('../src/server/classroom/tasks.ts');
const { getPractice, submitPractice, getSubmission } =
  await import('../src/server/practice/service.ts');
const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');
test('人工复核原答案不变、分数与学情联动、反馈、幂等、版本冲突和权限审计', async (t) => {
  const db = new PGlite(),
    old = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test-only';
  globalThis.zhixuPool = { connect: async () => ({ query: db.query.bind(db), release() {} }) };
  t.after(async () => {
    delete globalThis.zhixuPool;
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
    await db.close();
  });
  for (const m of [
    '001_initial',
    '002_practice_v2',
    '003_classroom_workspace',
    '004_task_drafts',
    '005_teacher_answer_review',
  ])
    await db.exec(await read(`db/migrations/${m}.sql`));
  async function account(username, role) {
    const {
      rows: [u],
    } = await db.query(
      "INSERT INTO app_user(username,password_hash) VALUES($1,'test') RETURNING id,username",
      [username],
    );
    return { ...u, role };
  }
  const teacher = await account('review_teacher', 'TEACHER'),
    other = await account('review_other', 'TEACHER'),
    student = await account('review_student', 'STUDENT'),
    outsider = await account('review_outsider', 'STUDENT');
  const classroom = await createClassroom(teacher, { name: '复核班' });
  await joinClassroom(student, { joinCode: classroom.joinCode });
  const records = JSON.parse(await read('fixtures/server/question-bank.json')).filter((r) =>
    ['Q09', 'Q02', 'Q01'].includes(r.question.id),
  );
  const ids = [];
  for (const r of records) {
    ids.push(
      (
        await db.query(
          'INSERT INTO question_version(question_key,version,public_question,reference_answer,grading,source,is_published) VALUES($1,1,$2,$3,$4,$5,true) RETURNING id',
          [r.question.id, r.question, r.reference, r.grading, r.source],
        )
      ).rows[0].id,
    );
  }
  const task = await saveDraft(teacher, classroom.id, null, { title: '复核任务', versionIds: ids });
  await publishTask(teacher, classroom.id, task.id, { revision: task.revision, confirmed: true });
  const started = await startTask(student, task.id),
    practice = await getPractice(student.id, started.id);
  const submitted = await submitPractice(student.id, practice.id, {
    answers: practice.items.map((i) => ({
      practiceItemId: i.id,
      answer:
        i.question.type === 'SINGLE_CHOICE'
          ? { type: 'SINGLE_CHOICE', selectedOptionId: 'C' }
          : i.question.type === 'FILL_BLANK'
            ? { type: 'FILL_BLANK', blanks: [{ blankId: 'b1', values: ['待人工核对'] }] }
            : {
                type: i.question.type,
                parts: i.question.parts.map((p) => ({ partId: p.id, text: '原始证明过程' })),
              },
    })),
  });
  const before = await getSubmission(student.id, submitted.data.submissionId);
  assert.equal(before.pendingCount, 2);
  assert.equal(before.score, null);
  const proof = before.items.find((i) => i.question.id === 'Q09'),
    blank = before.items.find((i) => i.question.id === 'Q02'),
    auto = before.items.find((i) => i.question.id === 'Q01');
  const body = {
    practiceItemId: proof.practiceItemId,
    requestId: randomUUID(),
    expectedRevision: 0,
    decision: 'CORRECT',
    feedback: '证明思路成立。',
    confirmed: true,
  };
  await assert.rejects(reviewTaskAnswer(student, classroom.id, task.id, student.id, body), {
    status: 403,
  });
  await assert.rejects(reviewTaskAnswer(other, classroom.id, task.id, student.id, body), {
    status: 404,
  });
  await assert.rejects(reviewTaskAnswer(teacher, classroom.id, task.id, outsider.id, body), {
    status: 404,
  });
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, { ...body, confirmed: false }),
    { status: 400 },
  );
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, { ...body, feedback: ' ' }),
    { status: 400 },
  );
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
      ...body,
      practiceItemId: auto.practiceItemId,
    }),
    { status: 409 },
  );
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
      ...body,
      practiceItemId: randomUUID(),
    }),
    { status: 404 },
  );
  assert.deepEqual(await reviewTaskAnswer(teacher, classroom.id, task.id, student.id, body), {
    revision: 1,
    alreadySaved: false,
  });
  let result = await getSubmission(student.id, before.id);
  assert.equal(result.score, null);
  assert.equal(result.pendingCount, 1);
  assert.equal(result.gradedCount, 2);
  const reviewed = result.items.find((i) => i.practiceItemId === proof.practiceItemId);
  assert.equal(reviewed.review.feedback, body.feedback);
  assert.equal(reviewed.review.reviewerName, teacher.username);
  assert.deepEqual(reviewed.answer, proof.answer);
  assert.deepEqual(await reviewTaskAnswer(teacher, classroom.id, task.id, student.id, body), {
    revision: 1,
    alreadySaved: true,
  });
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
      ...body,
      feedback: '更改同一请求',
    }),
    { status: 409 },
  );
  await assert.rejects(
    reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
      ...body,
      requestId: randomUUID(),
    }),
    { status: 409 },
  );
  await reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
    ...body,
    practiceItemId: blank.practiceItemId,
    requestId: randomUUID(),
    decision: 'INCORRECT',
    feedback: '应写出数值2。',
  });
  result = await getSubmission(student.id, before.id);
  assert.equal(result.score, 2);
  assert.equal(result.pendingCount, 0);
  assert.equal(result.gradingStatus, 'GRADED');
  let report = await getClassroomTaskReport(teacher, classroom.id, task.id);
  assert.equal(report.counts.pending, 0);
  assert.equal(report.counts.averageScore, 2);
  await reviewTaskAnswer(teacher, classroom.id, task.id, student.id, {
    ...body,
    requestId: randomUUID(),
    expectedRevision: 1,
    decision: 'INCORRECT',
    feedback: '更正：关键证明缺少条件。',
  });
  result = await getSubmission(student.id, before.id);
  assert.equal(result.score, 1);
  assert.equal(result.submittedAt, before.submittedAt);
  assert.equal(
    result.items.find((i) => i.practiceItemId === proof.practiceItemId).review.revision,
    2,
  );
  report = await getClassroomTaskReport(teacher, classroom.id, task.id);
  assert.equal(report.counts.averageScore, 1);
  const history = (
    await db.query(
      'SELECT revision,previous_is_correct,is_correct FROM submission_answer_review WHERE submission_id=$1 AND practice_item_id=$2 ORDER BY revision',
      [before.id, proof.practiceItemId],
    )
  ).rows;
  assert.deepEqual(history, [
    { revision: 1, previous_is_correct: null, is_correct: true },
    { revision: 2, previous_is_correct: true, is_correct: false },
  ]);
});
