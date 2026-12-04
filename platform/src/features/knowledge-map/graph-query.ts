import {
  STUDY_RETURN_PARAM,
  UPLOAD_TOPIC_LIMIT,
  UPLOAD_TOPIC_PARAM,
} from '@/shared/api/knowledge-tags';

export function graphQuery({
  node,
  question,
  topic,
  studyReturn,
}: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  if (typeof node === 'string') query.set('node', node);
  if (typeof question === 'string') query.set('question', question);
  if (typeof studyReturn === 'string') query.set(STUDY_RETURN_PARAM, studyReturn);
  for (const code of (typeof topic === 'string' ? [topic] : (topic ?? [])).slice(
    0,
    UPLOAD_TOPIC_LIMIT,
  ))
    query.append(UPLOAD_TOPIC_PARAM, code);
  return query.size ? '?' + query.toString() : '';
}
