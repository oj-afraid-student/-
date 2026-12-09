import 'server-only';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { CurrentUser, Subject } from '@/shared/contracts';
import type { EditableGraphNode, MemberKnowledgeGraph } from '@/shared/contracts/member-graph';
import { validateStructure, type GraphNode } from '@/features/knowledge-map/graph-model';
import { buildPhysicsDirectory } from '@/features/knowledge-map/physics-directory';
import { readKnowledgeDetails } from '@/server/catalog/service';
import { withTransaction } from '@/server/db';
import { ApiError } from '@/server/http';
import { readStudentProgress } from '@/server/progress/service';
import { requireClassroomMember, requireManagedClassroom } from './service';
import geometry from '../../../public/content/geometry-knowledge-map.json' with { type: 'json' };

const id = z.string().min(1).max(128);
const customId = /^custom:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const saveSchema = z
  .object({
    subject: z.enum(['MATH', 'PHYSICS']),
    expectedRevision: z.number().int().min(0).max(2147483646),
    nodes: z
      .array(
        z
          .object({
            id,
            label: z.string().trim().min(1).max(60),
            parentId: id.nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

type StoredChange = { id: string; label?: string; parentId?: string | null };
type StoredGraph = { revision: number; changes: StoredChange[] };

async function baseNodes(client: PoolClient, subject: Subject): Promise<GraphNode[]> {
  return subject === 'PHYSICS'
    ? buildPhysicsDirectory(await readKnowledgeDetails(client, subject)).nodes
    : (geometry.data.nodes as GraphNode[]);
}

function restoreNodes(base: GraphNode[], changes: StoredChange[]) {
  if (!base.length || !changes.length) return { nodes: base, needsReview: false };
  const baseIds = new Set(base.map((node) => node.id));
  const additions = changes.filter((node) => customId.test(node.id));
  const allIds = new Set([...baseIds, ...additions.map(({ id }) => id)]);
  const rootId = base.find((node) => node.parentId === null)!.id;
  const changeById = new Map(changes.map((node) => [node.id, node]));
  let needsReview = changes.some(({ id }) => !allIds.has(id));
  function resolveParent(parentId: string | null | undefined, fallback: string | null) {
    if (parentId === undefined || parentId === null || allIds.has(parentId))
      return parentId ?? fallback;
    needsReview = true;
    return fallback;
  }
  const nodes: GraphNode[] = [
    ...base.map((node) => {
      const change = changeById.get(node.id);
      return {
        ...node,
        label: change?.label ?? node.label,
        parentId: resolveParent(change?.parentId, node.parentId),
      };
    }),
    ...additions.map((node) => ({
      id: node.id,
      label: node.label!,
      parentId: resolveParent(node.parentId, rootId),
      kind: 'group' as const,
    })),
  ];
  try {
    validateStructure({ nodes, placeholder: false });
    return { nodes, needsReview };
  } catch {
    return { nodes: base, needsReview: true };
  }
}

function deriveChanges(base: GraphNode[], nodes: EditableGraphNode[]): StoredChange[] {
  if (!base.length) throw new ApiError('CONFLICT', 409, '该学科的知识目录尚未准备好。');
  const byId = new Map(base.map((node) => [node.id, node]));
  const provided = new Set(nodes.map((node) => node.id));
  if (base.some((node) => !provided.has(node.id)))
    throw new ApiError('CONFLICT', 409, '正式目录已更新或缺少正式节点，请刷新后重新编辑。');
  if (nodes.some((node) => !byId.has(node.id) && !customId.test(node.id)))
    throw new ApiError('VALIDATION_ERROR', 400, '包含无效的自定义节点编号。');
  const rootId = base.find((node) => node.parentId === null)!.id;
  if (nodes.some((node) => (node.id === rootId) !== (node.parentId === null)))
    throw new ApiError('VALIDATION_ERROR', 400, '图谱必须保留原总览节点，其他节点需要上级。');
  try {
    validateStructure({ nodes, placeholder: false });
  } catch (error) {
    throw new ApiError(
      'VALIDATION_ERROR',
      400,
      error instanceof Error ? error.message : '无效的图谱关系。',
    );
  }
  return nodes.flatMap((node): StoredChange[] => {
    const official = byId.get(node.id);
    if (!official) return [node];
    const change: StoredChange = { id: node.id };
    if (node.label !== official.label) change.label = node.label;
    if (node.parentId !== official.parentId) change.parentId = node.parentId;
    return change.label !== undefined || change.parentId !== undefined ? [change] : [];
  });
}

type GraphTarget = {
  classroomId: string;
  studentId: string;
  classroomName: string;
  studentName: string;
};

async function teacherTarget(
  client: PoolClient,
  user: CurrentUser,
  classroomId: string,
  studentId: string,
  lock = false,
): Promise<GraphTarget> {
  const classroom = await requireManagedClassroom(client, user, classroomId);
  const member = await requireClassroomMember(client, classroom.id, studentId, lock);
  return {
    classroomId: classroom.id,
    studentId: member.studentId,
    classroomName: classroom.name,
    studentName: member.username,
  };
}

async function readGraph(
  client: PoolClient,
  target: GraphTarget,
  subject: Subject,
): Promise<MemberKnowledgeGraph> {
  const {
    rows: [stored],
  } = await client.query<StoredGraph>(
    `SELECT revision, changes FROM classroom_member_knowledge_graph
      WHERE classroom_id = $1 AND student_id = $2 AND subject = $3`,
    [target.classroomId, target.studentId, subject],
  );
  const base = await baseNodes(client, subject);
  const { nodes, needsReview } = restoreNodes(base, stored?.changes ?? []);
  const progress = await readStudentProgress(client, target.studentId, subject);
  const knowledgeProgress = Object.fromEntries(
    progress.points.map(({ id, attemptCount, gradedCount, correctCount, accuracy }) => [
      id,
      { attemptCount, gradedCount, correctCount, accuracy },
    ]),
  );
  return {
    classroomName: target.classroomName,
    studentName: target.studentName,
    subject,
    revision: stored?.revision ?? 0,
    nodes,
    needsReview,
    knowledgeProgress,
  };
}

export function getTeacherMemberGraph(
  user: CurrentUser,
  id: string,
  studentId: string,
  subject: Subject,
) {
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return readGraph(client, await teacherTarget(client, user, id, studentId), subject);
  });
}

export function getMyClassroomGraph(user: CurrentUser, id: string, subject: Subject) {
  if (user.role === 'TEACHER') throw new ApiError('FORBIDDEN', 403, '请通过教师工作台管理图谱。');
  if (!z.uuid().safeParse(id).success)
    throw new ApiError('VALIDATION_ERROR', 400, '无效的班级编号。');
  return withTransaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const member = await requireClassroomMember(client, id, user.id);
    const {
      rows: [classroom],
    } = await client.query<{ name: string }>('SELECT name FROM classroom WHERE id = $1', [id]);
    return readGraph(
      client,
      {
        classroomId: id,
        studentId: member.studentId,
        classroomName: classroom.name,
        studentName: member.username,
      },
      subject,
    );
  });
}

export function saveTeacherMemberGraph(
  user: CurrentUser,
  id: string,
  studentId: string,
  raw: unknown,
) {
  return withTransaction(async (client) => {
    const target = await teacherTarget(client, user, id, studentId, true);
    const parsed = saveSchema.safeParse(raw);
    if (!parsed.success)
      throw new ApiError(
        'VALIDATION_ERROR',
        400,
        '图谱最多支持 200 个节点，每个名称需为 1—60 个字符。',
      );
    const { subject, expectedRevision, nodes } = parsed.data;
    const changes = deriveChanges(await baseNodes(client, subject), nodes);
    const params = [
      target.classroomId,
      target.studentId,
      subject,
      JSON.stringify(changes),
    ] as const;
    const result =
      expectedRevision === 0
        ? await client.query(
            `INSERT INTO classroom_member_knowledge_graph (classroom_id, student_id, subject, revision, changes)
            VALUES ($1, $2, $3, 1, $4) ON CONFLICT DO NOTHING RETURNING revision`,
            [...params],
          )
        : await client.query(
            `UPDATE classroom_member_knowledge_graph SET revision = revision + 1, changes = $4
            WHERE classroom_id = $1 AND student_id = $2 AND subject = $3 AND revision = $5
            RETURNING revision`,
            [...params, expectedRevision],
          );
    if (result.rows.length !== 1)
      throw new ApiError('CONFLICT', 409, '图谱已被更新，请重新加载后再编辑。');
    return readGraph(client, target, subject);
  });
}
