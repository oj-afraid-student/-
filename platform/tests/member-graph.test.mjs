import './helpers/server-loader.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { importContent, readContentRelease } from '../scripts/lib/content.mjs';

const { createClassroom, joinClassroom, removeClassroomMember } =
  await import('../src/server/classroom/service.ts');
const { getMyClassroomGraph, getTeacherMemberGraph, saveTeacherMemberGraph } =
  await import('../src/server/classroom/member-graph.ts');
const { createPractice, submitPractice } = await import('../src/server/practice/service.ts');

test('成员图谱按班级、学生及学科保存，并限制写入权限和结构', async (t) => {
  const db = new PGlite();
  const oldDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test-only';
  globalThis.zhixuPool = { connect: async () => ({ query: db.query.bind(db), release() {} }) };
  t.after(async () => {
    delete globalThis.zhixuPool;
    if (oldDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = oldDatabaseUrl;
    await db.close();
  });
  const migrations = new URL('../db/migrations/', import.meta.url);
  for (const name of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(name, migrations), 'utf8'));
  }
  await importContent(db, readContentRelease({ includePhysics: true }));

  async function account(username, role) {
    const {
      rows: [user],
    } = await db.query(
      "INSERT INTO app_user(username, password_hash) VALUES ($1, 'test') RETURNING id, username",
      [username],
    );
    return { ...user, role };
  }
  const teacher = await account('graph_teacher', 'TEACHER');
  const otherTeacher = await account('other_teacher', 'TEACHER');
  const student = await account('graph_student', 'STUDENT');
  const otherStudent = await account('other_student', 'STUDENT');
  const classroom = await createClassroom(teacher, { name: '知识图谱班' });
  const secondClass = await createClassroom(teacher, { name: '另一个班' });
  await joinClassroom(student, { joinCode: classroom.joinCode });
  await joinClassroom(otherStudent, { joinCode: classroom.joinCode });
  await joinClassroom(student, { joinCode: secondClass.joinCode });

  const practice = await createPractice(student.id, {
    mode: 'EXPLICIT',
    subject: 'PHYSICS',
    questionIds: ['PHY-01'],
  });
  const [item] = practice.items;
  await submitPractice(student.id, practice.id, {
    answers: [
      { practiceItemId: item.id, answer: { type: 'SINGLE_CHOICE', selectedOptionId: 'A' } },
    ],
  });

  const { id: classId } = classroom;
  const subject = 'PHYSICS';
  const baseline = await getTeacherMemberGraph(teacher, classId, student.id, subject);
  assert.equal(baseline.revision, 0);
  assert.equal(baseline.classroomName, classroom.name);
  assert.equal(baseline.studentName, student.username);
  assert.ok(
    Object.values(baseline.knowledgeProgress).some(({ correctCount }) => correctCount === 1),
  );
  const officialNodes = baseline.nodes.map(({ id, label, parentId }) => ({ id, label, parentId }));
  const root = officialNodes.find(({ parentId }) => parentId === null);
  const unit = officialNodes.find(({ id }) => id === 'unit:PH-SG-04');
  const customNode = { id: 'custom:' + randomUUID(), label: '碰撞复习', parentId: root.id };
  const changedUnit = { ...unit, label: '弹性碰撞专练', parentId: customNode.id };
  const nodes = [
    ...officialNodes.map((node) => (node.id === unit.id ? changedUnit : node)),
    customNode,
  ];
  const edit = { subject, expectedRevision: 0, nodes };
  const save = (body) => saveTeacherMemberGraph(teacher, classId, student.id, body);

  await assert.rejects(save({ ...edit, nodes: nodes.filter(({ id }) => id !== unit.id) }), {
    status: 409,
  });
  await assert.rejects(save({ ...edit, nodes: [...nodes, root] }), { status: 400 });
  await assert.rejects(
    save({
      ...edit,
      nodes: nodes.map((node) =>
        node.id === customNode.id ? { ...node, parentId: unit.id } : node,
      ),
    }),
    { status: 400 },
  );
  await assert.rejects(
    save({
      ...edit,
      nodes: nodes.map((node) =>
        node.id === customNode.id ? { ...node, parentId: 'missing' } : node,
      ),
    }),
    { status: 400 },
  );

  const saved = await save(edit);
  assert.equal(saved.revision, 1);
  assert.equal(saved.needsReview, false);
  assert.deepEqual(
    saved.nodes.find(({ id }) => id === customNode.id),
    { ...customNode, kind: 'group' },
  );
  assert.equal(saved.nodes.find(({ id }) => id === unit.id).parentId, customNode.id);
  assert.deepEqual(saved.knowledgeProgress, baseline.knowledgeProgress);
  assert.deepEqual(await getMyClassroomGraph(student, classId, subject), saved);
  await assert.rejects(save(edit), { status: 409 });
  await assert.rejects(getTeacherMemberGraph(otherTeacher, classId, student.id, subject), {
    status: 404,
  });
  await assert.rejects(saveTeacherMemberGraph(otherTeacher, classId, student.id, edit), {
    status: 404,
  });
  await assert.rejects(saveTeacherMemberGraph(student, classId, student.id, edit), { status: 403 });
  assert.equal((await getMyClassroomGraph(otherStudent, classId, subject)).revision, 0);
  assert.equal((await getMyClassroomGraph(student, secondClass.id, subject)).revision, 0);
  assert.equal((await getMyClassroomGraph(student, classId, 'MATH')).revision, 0);

  await removeClassroomMember(teacher, classId, { studentId: student.id });
  await assert.rejects(getTeacherMemberGraph(teacher, classId, student.id, subject), {
    status: 404,
  });
  await assert.rejects(getMyClassroomGraph(student, classId, subject), { status: 404 });
  await assert.rejects(save({ ...edit, expectedRevision: 1 }), { status: 404 });
  await joinClassroom(student, { joinCode: classroom.joinCode });
  assert.deepEqual(await getMyClassroomGraph(student, classId, subject), saved);
  const revert = await save({ subject, expectedRevision: 1, nodes: officialNodes });
  assert.equal(revert.revision, 2);
  assert.deepEqual(revert.nodes, baseline.nodes);
});
