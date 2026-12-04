import type { Subject } from '@/shared/contracts';
import { subjectPath } from '@/shared/subjects';
import { request } from './client';
import { HINT_REQUEST_TIMEOUT_MS } from './timeouts';

interface KnowledgeTag {
  id: string;
  title: string;
  reason: string;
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

export function uploadedTopicHref(ids: string[], returnId: string, subject: Subject = 'MATH') {
  const query = new URLSearchParams();
  for (const id of [...new Set(ids)].slice(0, UPLOAD_TOPIC_LIMIT))
    query.append(UPLOAD_TOPIC_PARAM, id);
  query.set(STUDY_RETURN_PARAM, returnId);
  return subjectPath(subject, '/knowledge-map?' + query.toString());
}

export function studyReturnHref(id: string, subject: Subject = 'MATH') {
  return subjectPath(
    subject,
    '/study?' + new URLSearchParams({ [STUDY_RETURN_PARAM]: id }).toString(),
  );
}
