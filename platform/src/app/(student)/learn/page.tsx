import { LearningList } from '@/features/learning/learning-view';
import { MathTopicSelection } from '@/features/learning/math-topic-selection';
import { findMathTopic, MATH_TOPIC_PARAM } from '@/shared/math-topics';

export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const topic = findMathTopic((await searchParams)[MATH_TOPIC_PARAM]);
  return topic ? <LearningList mathTopic={topic} /> : <MathTopicSelection path="/learn" />;
}
