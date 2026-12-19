import './helpers/server-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const { searchQuestions, questionCategories } =
  await import('../src/server/classroom/question-search.ts');
const { groupBankUnits } = await import('../src/features/classroom/question-groups.ts');
const { taskPaper } = await import('../src/server/classroom/paper.ts');
const { createClassroom, joinClassroom } = await import('../src/server/classroom/service.ts');
const { saveDraft, publishTask, startTask } = await import('../src/server/classroom/tasks.ts');
const { getPractice } = await import('../src/server/practice/service.ts');
const read = (f) => readFile(new URL('../' + f, import.meta.url), 'utf8');

test('组卷按图谱专题和单元顺序分组，保留有题但尚未归入专题的单元', () => {
  const groups = (subject, ids) =>
    groupBankUnits(
      subject,
      ids.map((id) => ({ id, title: id, points: [] })),
    ).map((group) => [group.title, group.units.map((unit) => unit.id)]);
  assert.deepEqual(groups('MATH', ['SL-02', 'E1', 'NEW', 'JT-02', 'SG-03', 'SL-01']), [
    ['立体几何', ['SG-03', 'E1']],
    ['解三角形', ['JT-02']],
    ['数列', ['SL-01', 'SL-02']],
    ['其他单元', ['NEW']],
  ]);
  assert.deepEqual(groups('PHYSICS', ['PH-KIN-01', 'PH-E1', 'PH-SG-01']), [
    ['动量及其守恒定律', ['PH-SG-01', 'PH-E1']],
    ['直线运动', ['PH-KIN-01']],
  ]);
});

test('分页选题与知识目录、两版试卷隔离、固定题序和版本及权限', async (t) => {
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
  for (const m of ['001_initial', '002_practice_v2', '003_classroom_workspace', '004_task_drafts'])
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
  const teacher = await account('paper_teacher', 'TEACHER'),
    other = await account('other_teacher', 'TEACHER'),
    student = await account('paper_student', 'STUDENT');
  await db.query('INSERT INTO knowledge_point(id,title,sort_order,content) VALUES($1,$2,1,$3)', [
    'SG-01',
    '空间关系',
    {
      knowledgeIds: ['G1-01', 'G1-02'],
      sections: [
        { id: 'G1-01', title: '平面基本事实' },
        { id: 'G1-02', title: '空间直线' },
      ],
    },
  ]);
  const bank = JSON.parse(await read('fixtures/server/question-bank.json'));
  const records = bank.filter((q) => ['Q01', 'Q02', 'Q03'].includes(q.question.id));
  async function insert(record, version = 1, published = true) {
    const q = { ...record.question, version };
    return (
      await db.query(
        'INSERT INTO question_version(question_key,version,public_question,reference_answer,grading,source,is_published) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [
          q.id,
          version,
          q,
          { ...record.reference, explanation: 'TEACHER_ONLY_SOLUTION' },
          record.grading,
          record.source,
          published,
        ],
      )
    ).rows[0].id;
  }
  for (const q of records) await insert(q);
  const q01 = records.find((q) => q.question.id === 'Q01');
  await insert(q01, 2);
  await insert(q01, 3, false);
  const filter = {
    subject: '',
    unitId: '',
    knowledgeId: '',
    keyword: '',
    type: '',
    difficulty: '',
    page: 1,
    pageSize: 2,
  };
  const first = await searchQuestions(teacher, filter);
  assert.equal(first.total, 3);
  assert.equal(first.items.length, 2);
  assert.equal(first.items[0].question.version, 2);
  const second = await searchQuestions(teacher, { ...filter, page: 2 });
  assert.equal(second.total, 3);
  assert.equal(second.items.length, 1);
  assert.ok(!first.items.some((q) => q.versionId === second.items[0].versionId));
  assert.equal((await searchQuestions(teacher, { ...filter, page: 100 })).total, 3);
  assert.equal(
    (await searchQuestions(teacher, { ...filter, keyword: 'Q02' })).items[0].question.id,
    'Q02',
  );
  assert.equal((await searchQuestions(teacher, { ...filter, keyword: '%' })).total, 0);
  assert.equal((await searchQuestions(teacher, { ...filter, subject: 'PHYSICS' })).total, 0);
  assert.equal((await searchQuestions(teacher, { ...filter, knowledgeId: 'missing' })).total, 0);
  assert.equal((await searchQuestions(teacher, { ...filter, type: 'FILL_BLANK' })).total, 1);
  const unit = await searchQuestions(teacher, { ...filter, unitId: 'SG-01', knowledgeId: 'G1-01' });
  assert.ok(unit.total >= 1);
  await assert.rejects(searchQuestions(student, filter), { status: 403 });
  await assert.rejects(questionCategories(student), { status: 403 });
  await assert.rejects(searchQuestions(teacher, { ...filter, pageSize: 1000 }), { status: 400 });
  const categories = await questionCategories(teacher);
  assert.equal(categories[0].points[0].title, '平面基本事实');
  const classroom = await createClassroom(teacher, { name: '组卷测试班' });
  await joinClassroom(student, { joinCode: classroom.joinCode });
  const chosen = [...first.items].reverse();
  const draft = await saveDraft(teacher, classroom.id, null, {
    title: '固定版本试卷',
    versionIds: chosen.map((q) => q.versionId),
  });
  await publishTask(teacher, classroom.id, draft.id, { revision: draft.revision, confirmed: true });
  const studentPaper = await taskPaper(teacher, classroom.id, draft.id, 'student'),
    analysis = await taskPaper(teacher, classroom.id, draft.id, 'analysis');
  assert.equal(studentPaper.title, analysis.title);
  assert.deepEqual(
    studentPaper.questions.map((q) => q.question),
    analysis.questions.map((q) => q.question),
  );
  assert.ok(!JSON.stringify(studentPaper).includes('TEACHER_ONLY_SOLUTION'));
  assert.ok(!JSON.stringify(studentPaper).includes('reference'));
  assert.ok(JSON.stringify(analysis).includes('TEACHER_ONLY_SOLUTION'));
  await assert.rejects(taskPaper(student, classroom.id, draft.id, 'analysis'), { status: 403 });
  await assert.rejects(taskPaper(other, classroom.id, draft.id, 'student'), { status: 404 });
  await assert.rejects(taskPaper(teacher, classroom.id, draft.id, 'invalid'), { status: 400 });
  await insert(q01, 4);
  const after = await taskPaper(teacher, classroom.id, draft.id, 'student');
  assert.deepEqual(after.questions, studentPaper.questions);
  const started = await startTask(student, draft.id),
    practice = await getPractice(student.id, started.id);
  assert.deepEqual(
    practice.items.map((i) => i.question),
    studentPaper.questions.map((i) => i.question),
  );
  assert.ok(!JSON.stringify(practice).includes('TEACHER_ONLY_SOLUTION'));

  await t.test('分科目录只列出当前已发布版本能筛到的单元和知识点', async () => {
    await db.query(
      `INSERT INTO knowledge_point(id,title,sort_order,content) VALUES
       ('PH-SG-01','动量',1,'{"knowledgeIds":["A","B"]}'),
       ('PH-SG-02','冲量',2,'{"knowledgeIds":["C"]}'),
       ('PH-KIN-01','直线运动',1,'{}')`,
    );
    const physics = (unitIds, knowledgeIds) => ({
      ...q01,
      question: { ...q01.question, id: 'PHY-01', subject: 'PHYSICS', unitIds, knowledgeIds },
    });
    await insert(physics(['PH-KIN-01'], ['X']));
    await insert(physics(['PH-SG-01', 'PH-SG-02'], ['B', 'C']), 2);
    await insert(physics(['PH-SG-01'], ['A']), 3, false);
    await assert.rejects(questionCategories(student, 'PHYSICS'), { status: 403 });
    assert.deepEqual(
      (await questionCategories(teacher, 'MATH')).map((u) => u.id),
      ['SG-01'],
    );
    const units = await questionCategories(teacher, 'PHYSICS');
    assert.deepEqual(
      units.map((u) => [u.id, u.points.map((p) => p.id)]),
      [
        ['PH-SG-01', ['B']],
        ['PH-SG-02', ['C']],
      ],
    );
    for (const unit of units) {
      const result = await searchQuestions(teacher, {
        ...filter,
        subject: 'PHYSICS',
        unitId: unit.id,
        knowledgeId: unit.points[0].id,
      });
      assert.equal(result.total, 1);
      assert.equal(result.items[0].question.version, 2);
    }
  });
});
