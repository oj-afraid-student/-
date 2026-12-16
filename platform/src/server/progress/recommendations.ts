import 'server-only';
import type {
  PracticeRecommendation,
  ProgressEvidence,
  StudentProgress,
  Subject,
} from '@/shared/contracts';
import { publicQuestion } from '@/server/practice/catalog';
import type { QuestionVersionRecord } from '@/server/practice/contracts';

export function rankedEvidence(profile: StudentProgress): ProgressEvidence[] {
  return profile.points
    .flatMap(({ id, title, accuracy, gradedCount, correctCount }) =>
      accuracy === null
        ? []
        : [
            {
              id,
              title,
              accuracy,
              gradedCount,
              correctCount,
              insufficientEvidence: gradedCount < profile.minimumGradedCount,
            },
          ],
    )
    .sort((a, b) => a.accuracy - b.accuracy || b.gradedCount - a.gradedCount);
}

const difficultyOrder = { BASIC: 0, INTERMEDIATE: 1, COMPREHENSIVE: 2 };

export function recommendPractice(
  evidence: ProgressEvidence[],
  bank: readonly QuestionVersionRecord[],
  subject: Subject,
): PracticeRecommendation[] {
  const questions = bank
    .filter(
      (record) =>
        record.publicationStatus === 'PUBLISHED' && (record.question.subject ?? 'MATH') === subject,
    )
    .map((record) => record.question)
    .sort((a, b) => difficultyOrder[a.difficulty] - difficultyOrder[b.difficulty]);
  const recommended = new Set<string>();
  const result: PracticeRecommendation[] = [];

  // Give each knowledge point a turn before adding a second question for the same point.
  for (let round = 0; round < 2; round++) {
    for (const point of evidence) {
      const question = questions.find(
        (entry) =>
          !recommended.has(entry.id) &&
          (entry.knowledgeIds.includes(point.id) || entry.unitIds.includes(point.id)),
      );
      if (!question) continue;
      result.push({ question: publicQuestion(question), evidence: point });
      recommended.add(question.id);
      if (result.length === 6) return result;
    }
  }
  return result;
}
