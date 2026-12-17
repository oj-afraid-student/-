import './helpers/server-loader.mjs';
import { createRequire } from 'node:module';
import { randomBytes, createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { importContent, readContentRelease } from '../scripts/lib/content.mjs';

const { buildPhysicsDirectory } =
  await import('../src/features/knowledge-map/physics-directory.ts');
const { findPhysicsTopic, MOMENTUM_TOPIC, physicsTopics } =
  await import('../src/shared/physics-topics.ts');
const {
  graphFocus,
  questionsForNode,
  uploadTopicPaths,
  validateStructure,
  withPublishedQuestions,
} = await import('../src/features/knowledge-map/graph-model.ts');
const { getKnowledgeUnit, listKnowledgeUnits, listKnowledgeDetails, listPublishedQuestions } =
  await import('../src/server/catalog/service.ts');
const { getPhysicsExam } = await import('../src/server/catalog/physics-exams.ts');
const { requestHint } = await import('../src/server/ai/learning.ts');
const { searchQuestions } = await import('../src/server/classroom/question-search.ts');
const { getClassroomProgress } = await import('../src/server/classroom/class-progress.ts');
const { createClassroom, getClassroomMemberProgress, joinClassroom } =
  await import('../src/server/classroom/service.ts');
const { publishTask, saveDraft, startTask, studentTasks } =
  await import('../src/server/classroom/tasks.ts');
const { createPractice, getPractice, getSubmission, listSubmissions, submitPractice } =
  await import('../src/server/practice/service.ts');
const { getStudentProgress, getPracticeRecommendations } =
  await import('../src/server/progress/service.ts');

test('导入物理题库后，学生按学科作答和回看，教师能检索人船模型题', async (t) => {
  const db = new PGlite();
  const oldDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test-only';
  globalThis.zhixuPool = {
    query: db.query.bind(db),
    connect: async () => ({ query: db.query.bind(db), release() {} }),
  };
  t.after(async () => {
    delete globalThis.zhixuPool;
    if (oldDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = oldDatabaseUrl;
    await db.close();
  });
  for (const migration of [
    '001_initial',
    '002_practice_v2',
    '003_classroom_workspace',
    '004_task_drafts',
    '005_teacher_answer_review',
  ]) {
    await db.exec(
      await readFile(new URL(`../db/migrations/${migration}.sql`, import.meta.url), 'utf8'),
    );
  }
  const release = readContentRelease({ includePhysics: true });
  const {
    rows: [user],
  } = await db.query(
    "INSERT INTO app_user(username,password_hash) VALUES ('physics_test','test') RETURNING id,username",
  );
  const questionSelection = { mode: 'EXPLICIT', subject: 'PHYSICS', questionIds: ['PHY-01'] };
  const firstMomentum = release.bank.find(({ question }) => question.id === 'PHY-01');
  assert.equal(firstMomentum.question.version, 2);
  let imageNumber = 2;
  const oldStem = firstMomentum.question.stem.replace(
    /\$[^$]+\$/g,
    () => '![原题公式](/physics-content/image' + imageNumber++ + '.png)',
  );
  assert.equal(imageNumber, 6);
  const oldRelease = {
    ...release,
    bank: release.bank.map((record) =>
      record === firstMomentum
        ? { ...record, question: { ...record.question, version: 1, stem: oldStem } }
        : record,
    ),
  };
  assert.deepEqual(await importContent(db, oldRelease), { units: 76, questions: 115 });
  const oldPractice = await createPractice(user.id, questionSelection);
  assert.deepEqual(await importContent(db, release), { units: 76, questions: 115 });
  assert.deepEqual(await importContent(db, release), { units: 76, questions: 115 });
  await t.test('新练习使用 LaTeX，导入新版后存量练习仍引用原题面', async () => {
    const saved = await getPractice(user.id, oldPractice.id);
    assert.equal(saved.items[0].question.version, 1);
    assert.equal(saved.items[0].question.stem, oldStem);
    const latest = await createPractice(user.id, questionSelection);
    assert.equal(latest.items[0].question.version, 2);
    assert.match(latest.items[0].question.stem, /\$m=10\\,\\mathrm\{g\}\$/);
    assert.doesNotMatch(latest.items[0].question.stem, /!\[/);
  });
  await t.test('物理图谱按专题加载，保留默认动量并校验会话与查询参数', async (ctx) => {
    const token = randomBytes(32).toString('base64url');
    await db.query(
      "INSERT INTO app_session (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [user.id, createHash('sha256').update(token).digest('hex')],
    );
    // Supply only the Next.js cookie context. Session and catalog queries run against PGlite.
    const headers = createRequire(import.meta.url)('next/headers');
    const jar = new Map();
    ctx.mock.method(headers, 'cookies', async () => jar);
    const { NextRequest } = await import('next/server');
    const { GET } = await import('../src/app/api/v1/knowledge-map/physics/route.ts');
    const load = (query = '') =>
      GET(new NextRequest('http://localhost/api/v1/knowledge-map/physics' + query));
    assert.equal((await load('?physicsTopic=kin')).status, 401);
    jar.set('zhixu_session', { value: token });
    for (const topic of physicsTopics) {
      const response = await load('?physicsTopic=' + topic.id);
      assert.equal(response.status, 200, topic.id);
      const graph = validateStructure((await response.json()).data);
      assert.equal(graph.nodes[0].label, topic.title);
      if (topic.id !== MOMENTUM_TOPIC) {
        const exams = questionsForNode(graph, 'overview');
        assert.equal(exams.length, 40);
        assert.equal(new Set(exams.map((exam) => exam.id)).size, 40);
        for (const q of exams) {
          const source = getPhysicsExam(q.id);
          assert.equal(source.topicId, topic.id);
          assert.equal(q.stem, source.stem);
          assert.equal(q.examType, source.type);
          assert.equal(q.readingOnly, true);
          const point = graphFocus(graph, null, q.id);
          assert.equal(point.id, 'point:' + source.knowledgeId);
          assert.ok(questionsForNode(graph, point.id).includes(q));
          assert.ok(questionsForNode(graph, 'unit:' + source.unitId).includes(q));
        }
      }
      assert.deepEqual(
        new Set(graph.nodes.filter((n) => n.kind === 'unit').map((n) => n.code)),
        new Set(topic.unitIds),
      );
    }
    assert.equal(
      (await (await load()).json()).data.nodes[0].label,
      findPhysicsTopic(MOMENTUM_TOPIC).title,
    );
    for (const query of [
      '?physicsTopic=invalid',
      '?physicsTopic=kin&physicsTopic=opt',
      '?physicsTopic=kin&extra=1',
    ]) {
      assert.equal((await load(query)).status, 400, query);
    }
  });
  const physicsUnits = await listKnowledgeUnits('PHYSICS');
  assert.equal(physicsUnits.length, 61);
  assert.equal(physicsUnits.filter(({ extension }) => extension).length, 3);
  assert.equal((await listKnowledgeUnits()).length, 15);
  assert.equal((await getKnowledgeUnit('PH-SG-02', 'PHYSICS')).title, '动量定理');
  await assert.rejects(getKnowledgeUnit('PH-SG-02'), { status: 404 });
  const details = await listKnowledgeDetails('PHYSICS');
  const directory = validateStructure(
    buildPhysicsDirectory(details, findPhysicsTopic(MOMENTUM_TOPIC)),
  );
  const published = await listPublishedQuestions('PHYSICS');
  const graph = withPublishedQuestions(directory, published);
  assert.equal(graph.nodes.filter((node) => node.kind === 'unit').length, 10);
  assert.equal(graph.nodes.filter((node) => node.kind === 'point').length, 12);
  assert.equal(questionsForNode(graph, 'overview').length, 30);
  assert.equal(questionsForNode(graph, 'point:PH-SG-04').length, 7);
  assert.equal(graph.nodes.find(({ id }) => id === 'unit:PH-SG-04').label, '弹性碰撞（单元）');
  assert.equal(graph.nodes.find(({ id }) => id === 'point:PH-SG-04').label, '弹性碰撞');
  assert.deepEqual(questionsForNode(graph, 'point:PH-E2'), []);
  assert.ok(published.every(({ subject }) => subject === 'PHYSICS'));
  const exams = JSON.parse(
    await readFile(new URL('../fixtures/server/physics-exam-index.json', import.meta.url), 'utf8'),
  );
  const newTopics = physicsTopics.filter(({ id }) => id !== MOMENTUM_TOPIC);
  assert.equal(newTopics.length, 12);
  assert.equal(exams.length, 480);
  assert.equal(new Set(exams.map(({ id }) => id)).size, 480);
  assert.equal(new Set(exams.map(({ url }) => url)).size, 480);
  for (const topic of newTopics) {
    const dir = validateStructure(buildPhysicsDirectory(details, topic));
    assert.equal(dir.nodes[0].label, topic.title);
    assert.equal(dir.nodes.filter(({ kind }) => kind === 'unit').length, topic.unitIds.length);
    const related = exams.filter(({ topicId }) => topicId === topic.id);
    assert.equal(related.length, 40);
    assert.deepEqual(
      new Set(related.map(({ knowledgeId }) => knowledgeId)),
      new Set(dir.nodes.filter(({ kind }) => kind === 'point').map(({ code }) => code)),
    );
    for (const { id, unitId, url } of related) {
      assert.ok(topic.unitIds.includes(unitId));
      const original = getPhysicsExam(id);
      assert.equal(original?.topicId, topic.id);
      assert.ok(original?.stem.trim());
      assert.doesNotMatch(
        original.stem,
        /\\(?:xzanswer|tkanswer|jdanswer|memoanswer)\b|\banswer\s*=/,
      );
      assert.match(
        url,
        /^https:\/\/github\.com\/YLXDXX\/gaokao-physics-archive\/blob\/[a-f0-9]{40}\/.*#L\d+-L\d+$/,
      );
    }
  }
  assert.equal(getPhysicsExam('PHY-01'), undefined);
  assert.ok((await listPublishedQuestions()).every(({ subject }) => subject !== 'PHYSICS'));
  const paths = uploadTopicPaths(graph.nodes, ['PH-SG-04', 'PH-E1']);
  assert.deepEqual([...paths.leafIds], ['point:PH-SG-04', 'point:PH-E1']);
  assert.ok(
    ['overview', 'core', 'extension', 'unit:PH-SG-04', 'unit:PH-E1'].every((id) =>
      paths.nodeIds.has(id),
    ),
  );
  assert.ok(
    graph.nodes.find(({ id }) => id === 'point:PH-SG-04').detailHref.endsWith('#section-PH-SG-04'),
  );
  const physics = await createPractice(user.id, { mode: 'ALL', subject: 'PHYSICS' });
  assert.equal(physics.totalCount, 30);
  await t.test('动量练习按整题或小问获取物理提示，传入 LaTeX 和原题配图', async (ctx) => {
    const model = {
      ZHIXU_AI_BASE_URL: 'https://model.test/v1',
      ZHIXU_AI_API_KEY: 'test-key',
      ZHIXU_AI_MODEL: 'test-model',
    };
    const saved = Object.fromEntries(Object.keys(model).map((key) => [key, process.env[key]]));
    Object.assign(process.env, model);
    ctx.after(() => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const calls = [];
    ctx.mock.method(globalThis, 'fetch', async (_url, options) => {
      calls.push(JSON.parse(options.body).messages);
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: JSON.stringify({ hint: '先选定正方向，再写出各物体的初速度。' }) },
          },
        ],
      });
    });
    const single = physics.items.find(({ question }) => question.id === 'PHY-01');
    assert.deepEqual(single.question.figures, []);
    const progress = '我把向上取为正方向。草稿备注 /physics-content/image999999.png';
    await requestHint(user.id, physics.id, { itemId: single.id, progress });
    const [instructions, input] = calls[0];
    assert.match(instructions.content, /高中物理助教/);
    assert.match(instructions.content, /正方向/);
    assert.equal(typeof input.content, 'string');
    const singleInput = JSON.parse(input.content);
    assert.equal(singleInput.studentProgress, progress);
    assert.equal(singleInput.question.stem, single.question.stem);

    const written = physics.items.find(({ question }) => question.id === 'PHY-16');
    const target = written.question.parts.at(-1);
    const reply = await requestHint(user.id, physics.id, {
      itemId: written.id,
      partId: target.id,
      progress,
    });
    assert.match(reply.hint, /正方向/);
    const writtenInput = calls[1][1].content;
    assert.deepEqual(JSON.parse(writtenInput[0].text).target, target);
    assert.equal(writtenInput.filter(({ type }) => type === 'image_url').length, 1);
    assert.match(writtenInput[1].text, /\/physics-content\/image72\.png/);
  });
  assert.equal(
    physics.items.reduce((sum, { question }) => sum + question.figures.length, 0),
    20,
  );
  assert.ok(physics.items.every(({ question }) => question.subject === 'PHYSICS'));
  assert.ok(physics.items.every((item) => !('reference' in item.question)));
  const math = await createPractice(user.id, { mode: 'ALL' });
  assert.equal(math.totalCount, 85);
  assert.ok(math.items.every(({ question }) => question.subject === undefined));
  await assert.rejects(
    createPractice(user.id, { mode: 'EXPLICIT', subject: 'PHYSICS', questionIds: ['Q01'] }),
    { status: 404 },
  );
  const paper = await createPractice(user.id, {
    mode: 'EXPLICIT',
    subject: 'PHYSICS',
    questionIds: ['PHY-01', 'PHY-12', 'PHY-16'],
  });
  const [single, multiple, written] = paper.items;
  const { data } = await submitPractice(user.id, paper.id, {
    answers: [
      { practiceItemId: single.id, answer: { type: 'SINGLE_CHOICE', selectedOptionId: 'A' } },
      {
        practiceItemId: multiple.id,
        answer: { type: 'MULTIPLE_CHOICE', selectedOptionIds: ['C', 'D'] },
      },
      {
        practiceItemId: written.id,
        answer: {
          type: 'COMPREHENSIVE',
          parts: written.question.parts.map(({ id }) => ({ partId: id, text: '原始作答' })),
        },
      },
    ],
  });
  const result = await getSubmission(user.id, data.submissionId);
  assert.deepEqual(
    result.items.map(({ evaluation }) => evaluation.status),
    ['CORRECT', 'CORRECT', 'PENDING_REVIEW'],
  );
  assert.match(result.items[2].reference.answerText, /\$2\\sqrt\{10\}/);
  assert.doesNotMatch(result.items[2].reference.answerText, /!\[/);
  assert.equal((await listSubmissions(user.id, new URLSearchParams('subject=PHYSICS'))).total, 1);
  assert.equal((await listSubmissions(user.id, new URLSearchParams(), 'MATH')).total, 0);
  assert.equal((await getStudentProgress(user.id, 'PHYSICS')).overall.gradedCount, 2);
  assert.equal((await getStudentProgress(user.id, 'MATH')).overall.attemptCount, 0);
  const bank = await searchQuestions(
    { ...user, role: 'TEACHER' },
    {
      subject: 'PHYSICS',
      unitId: 'PH-SG-07',
      knowledgeId: '',
      keyword: 'PHY-11',
      type: '',
      difficulty: '',
      page: 1,
      pageSize: 10,
    },
  );
  assert.deepEqual(
    bank.items.map(({ question }) => question.id),
    ['PHY-11'],
  );

  const {
    rows: [teacherAccount],
  } = await db.query(
    "INSERT INTO app_user(username,password_hash) VALUES ('physics_teacher','test') RETURNING id,username",
  );
  const teacher = { ...teacherAccount, role: 'TEACHER' };
  const classroom = await createClassroom(teacher, { name: '动量专题班' });
  await joinClassroom(user, { joinCode: classroom.joinCode });
  const { rows: versions } = await db.query(
    "SELECT id, question_key FROM question_version WHERE question_key IN ('Q01', 'PHY-01')",
  );
  const byKey = new Map(versions.map(({ id, question_key }) => [question_key, id]));
  const expectedSubjects = new Map();
  for (const [title, keys, subject] of [
    ['物理练习', ['PHY-01'], 'PHYSICS'],
    ['数学练习', ['Q01'], 'MATH'],
    ['跨学科练习', ['Q01', 'PHY-01'], 'MATH'],
  ]) {
    const draft = await saveDraft(teacher, classroom.id, null, {
      title,
      versionIds: keys.map((key) => byKey.get(key)),
    });
    await publishTask(teacher, classroom.id, draft.id, {
      revision: draft.revision,
      confirmed: true,
    });
    expectedSubjects.set(draft.id, subject);
  }
  const assigned = await studentTasks(user);
  assert.deepEqual(new Map(assigned.map(({ id, subject }) => [id, subject])), expectedSubjects);
  const physicsTask = assigned.find(({ subject }) => subject === 'PHYSICS');
  const practice = await startTask(user, physicsTask.id);
  const {
    rows: [taskItem],
  } = await db.query('SELECT id FROM practice_item WHERE practice_id = $1', [practice.id]);
  const taskResult = await submitPractice(user.id, practice.id, {
    answers: [
      { practiceItemId: taskItem.id, answer: { type: 'SINGLE_CHOICE', selectedOptionId: 'A' } },
    ],
  });
  const completed = (await studentTasks(user)).find(({ id }) => id === physicsTask.id);
  assert.equal(completed.subject, 'PHYSICS');
  assert.equal(completed.submissionId, taskResult.data.submissionId);

  const mathPaper = await createPractice(user.id, { mode: 'EXPLICIT', questionIds: ['Q01'] });
  await submitPractice(user.id, mathPaper.id, {
    answers: [
      {
        practiceItemId: mathPaper.items[0].id,
        answer: { type: 'SINGLE_CHOICE', selectedOptionId: 'C' },
      },
    ],
  });
  for (const [subject, expectedCount] of [
    ['MATH', 1],
    ['PHYSICS', 2],
  ]) {
    const member = await getClassroomMemberProgress(teacher, classroom.id, user.id, subject);
    const own = await getStudentProgress(user.id, subject);
    assert.equal(member.progress.submissionCount, expectedCount);
    const aggregate = await getClassroomProgress(teacher, classroom.id, subject);
    assert.equal(aggregate.participatingCount, 1);
    assert.equal(aggregate.submissionCount, expectedCount);
    assert.deepEqual(aggregate.overall, own.overall);
    const recommendations = await getPracticeRecommendations(user.id, subject);
    assert.ok(recommendations.length > 0);
    for (const { question, evidence } of recommendations) {
      assert.equal(question.subject ?? 'MATH', subject);
      const point = own.points.find(({ id }) => id === evidence.id);
      const classPoint = aggregate.points.find(({ id }) => id === evidence.id);
      assert.ok(point && classPoint);
      assert.equal(evidence.accuracy, point.accuracy);
      assert.equal(evidence.gradedCount, classPoint.gradedCount);
      assert.equal(evidence.title, classPoint.title);
    }
    if (subject === 'PHYSICS') {
      assert.equal(aggregate.points.find(({ id }) => id === 'PH-G1-01').title, '动量的基本概念');
    }
    assert.deepEqual(member.progress, {
      ...own,
      points: own.points.map((point) => {
        const overview = { ...point };
        delete overview.latestSubmissionId;
        return overview;
      }),
    });
  }
  const legacy = await getClassroomMemberProgress(teacher, classroom.id, user.id);
  assert.equal(legacy.progress.submissionCount, 3);
  const { publishCandidate } = await import('../src/server/ai/publish.ts');
  const { candidateScopes } = await import('../src/server/ai/scope.ts');
  const scopes = await candidateScopes('PHYSICS');
  const knowledgeId = scopes.flatMap((unit) => unit.points)[0].id;
  const oldReviewers = process.env.ZHIXU_QUESTION_REVIEWER_IDS;
  process.env.ZHIXU_QUESTION_REVIEWER_IDS = teacher.id;
  try {
    const input = {
      requestId: '550e8400-e29b-41d4-a716-446655440000',
      confirmed: true,
      title: '上传动量题',
      stem: '质量2 kg，速度3 m/s，求动量大小。',
      fields: ['动量大小'],
      answers: ['6'],
      explanation: 'p=mv=6 kg·m/s。',
      type: 'FILL_BLANK',
      difficulty: 'BASIC',
      knowledgeIds: [knowledgeId],
      photo: 'data:image/jpeg;base64,/9j/AAAA',
      origin: 'UPLOAD',
    };
    await assert.rejects(publishCandidate(user.id, input), { status: 403 });
    const published = await publishCandidate(teacher.id, input);
    assert.deepEqual(await publishCandidate(teacher.id, input), published);
    const uploaded = await createPractice(user.id, {
      mode: 'EXPLICIT',
      subject: 'PHYSICS',
      questionIds: [published.id],
    });
    assert.equal(uploaded.items[0].question.subject, 'PHYSICS');
    assert.equal(uploaded.items[0].question.figures[0].src, input.photo);
    await assert.rejects(
      createPractice(user.id, { mode: 'EXPLICIT', subject: 'MATH', questionIds: [published.id] }),
      { status: 404 },
    );
  } finally {
    if (oldReviewers === undefined) delete process.env.ZHIXU_QUESTION_REVIEWER_IDS;
    else process.env.ZHIXU_QUESTION_REVIEWER_IDS = oldReviewers;
  }
});
