import type { Subject } from '@/shared/contracts';
import { MATH_TOPIC_PARAM, mathTopics } from '@/shared/math-topics';
import { PHYSICS_TOPIC_PARAM, physicsTopicForCode, physicsTopics } from '@/shared/physics-topics';
import { subjectPath } from '@/shared/subjects';
import { request } from './client';
import { HINT_REQUEST_TIMEOUT_MS } from './timeouts';

interface KnowledgeTag {
  id: string;
  title: string;
  reason: string;
  unitId?: string;
}

export function mathTopicsForTags(tags: readonly KnowledgeTag[], selected: readonly string[]) {
  const selectedUnits = new Set(
    tags.filter((tag) => selected.includes(tag.id)).map((tag) => tag.unitId),
  );
  return mathTopics.filter((topic) => topic.unitIds.some((id) => selectedUnits.has(id)));
}

export function topicsForTags(
  tags: readonly KnowledgeTag[],
  selected: readonly string[],
  subject: Subject,
) {
  if (subject === 'MATH') return mathTopicsForTags(tags, selected);
  const linked = new Set(
    selected.map((id) => physicsTopicForCode(tags.find((tag) => tag.id === id)?.unitId ?? id)?.id),
  );
  return physicsTopics.filter((topic) => linked.has(topic.id));
}

export function requestKnowledgeTags(
  stem: string,
  fields: string[],
  signal?: AbortSignal,
  subject: Subject = 'MATH',
) {
  return request<{ tags: KnowledgeTag[] }>('/api/v1', '/ai/candidates/tags', {
    method: 'POST',
    body: { stem, fields, ...(subject === 'PHYSICS' ? { subject } : {}) },
    signal,
    timeoutMs: HINT_REQUEST_TIMEOUT_MS,
  });
}

export const UPLOAD_TOPIC_PARAM = 'topic';
export const UPLOAD_TOPIC_LIMIT = 6;
export const STUDY_RETURN_PARAM = 'studyReturn';

export function uploadedTopicHref(
  ids: string[],
  returnId: string,
  subject: Subject = 'MATH',
  topic?: string,
) {
  const query = new URLSearchParams();
  for (const id of [...new Set(ids)].slice(0, UPLOAD_TOPIC_LIMIT))
    query.append(UPLOAD_TOPIC_PARAM, id);
  query.set(STUDY_RETURN_PARAM, returnId);
  if (topic) query.set(subject === 'PHYSICS' ? PHYSICS_TOPIC_PARAM : MATH_TOPIC_PARAM, topic);
  return subjectPath(subject, '/knowledge-map?' + query.toString());
}

export function studyReturnHref(id: string, subject: Subject = 'MATH') {
  return subjectPath(
    subject,
    '/study?' + new URLSearchParams({ [STUDY_RETURN_PARAM]: id }).toString(),
  );
}
