import 'server-only';
import type { KnowledgeProgress, ProgressCounts, StudentProgress } from '@/shared/contracts';
import directory from '../ai/geometry-directory.json' with { type: 'json' };

export interface ProgressAttempt {
  submissionId: string;
  questionId: string;
  knowledgeIds: string[];
  isCorrect: boolean | null;
}

export interface ProgressUnit {
  id: string;
  title: string;
  knowledgeIds: string[] | null;
  sections?: { id: string; title: string }[] | null;
}

const minimumGradedCount = 3;
const titles = new Map(
  directory.flatMap((unit) => unit.points.map(({ id, title }) => [id, title])),
);
const emptyCounts = () => ({ attemptCount: 0, gradedCount: 0, correctCount: 0 });
type Counts = ReturnType<typeof emptyCounts>;

function countAnswer(counts: Counts, isCorrect: boolean | null) {
  counts.attemptCount++;
  if (isCorrect !== null) counts.gradedCount++;
  if (isCorrect === true) counts.correctCount++;
}

function withAccuracy({ attemptCount, gradedCount, correctCount }: Counts): ProgressCounts {
  return {
    attemptCount,
    gradedCount,
    correctCount,
    accuracy: gradedCount ? correctCount / gradedCount : null,
  };
}

export function buildStudentProgress(units: ProgressUnit[], attempts: Iterable<ProgressAttempt>) {
  return tallyProgress(units, attempts).profile;
}

export function buildClassroomProgress(
  units: ProgressUnit[],
  attempts: Iterable<ProgressAttempt & { studentId: string }>,
) {
  const { profile, participatingStudents, studentsByPoint } = tallyProgress(units, attempts, true);
  const points = profile.points.map((point) => {
    const students = studentsByPoint.get(point.id);
    return {
      id: point.id,
      title: point.title,
      unitId: point.unitId,
      unitTitle: point.unitTitle,
      attemptCount: point.attemptCount,
      gradedCount: point.gradedCount,
      correctCount: point.correctCount,
      accuracy: point.accuracy,
      studentCount: students?.size ?? 0,
      gradedStudentCount: students ? [...students.values()].filter(Boolean).length : 0,
    };
  });
  const weakPointCriteria = {
    minimumGradedCount: profile.minimumGradedCount,
    minimumGradedStudents: 2,
    accuracyBelow: 0.6,
  };
  const eligible = points.filter(
    (point) =>
      point.gradedCount >= weakPointCriteria.minimumGradedCount &&
      point.gradedStudentCount >= weakPointCriteria.minimumGradedStudents,
  );
  const weakPoints = eligible
    .flatMap((point) =>
      point.accuracy !== null && point.accuracy < weakPointCriteria.accuracyBelow
        ? [{ ...point, accuracy: point.accuracy }]
        : [],
    )
    .sort(
      (a, b) =>
        a.accuracy - b.accuracy || b.gradedCount - a.gradedCount || a.id.localeCompare(b.id),
    );
  return {
    participatingCount: participatingStudents.size,
    submissionCount: profile.submissionCount,
    overall: profile.overall,
    points,
    weakPoints,
    weakPointCriteria,
    eligiblePointCount: eligible.length,
  };
}

// Callers supply the submitted answers grouped by submission, newest first.
function tallyProgress(
  units: ProgressUnit[],
  attempts: Iterable<ProgressAttempt & { studentId?: string }>,
  trackStudents = false,
) {
  const unitsById = new Map(units.map((unit) => [unit.id, unit]));
  const sectionTitles = new Map(
    units.flatMap(({ sections }) =>
      Array.isArray(sections) ? sections.map(({ id, title }) => [id, title] as const) : [],
    ),
  );
  const unitByPoint = new Map<string, ProgressUnit>();
  const tallies = new Map<string, Counts & { latestSubmissionId: string | null }>();
  for (const unit of units) {
    for (const id of unit.knowledgeIds ?? []) {
      unitByPoint.set(id, unit);
      tallies.set(id, { ...emptyCounts(), latestSubmissionId: null });
    }
  }

  const participatingStudents = new Set<string>();
  // Keep whether each student has at least one judged answer for this point.
  const studentsByPoint = new Map<string, Map<string, boolean>>();
  const overall = emptyCounts();
  let submissionCount = 0;
  let currentSubmissionId: string | null = null;
  const seenQuestions = new Set<string>();
  for (const attempt of attempts) {
    if (currentSubmissionId !== attempt.submissionId) {
      currentSubmissionId = attempt.submissionId;
      submissionCount++;
      seenQuestions.clear();
    }
    if (seenQuestions.has(attempt.questionId)) continue;
    seenQuestions.add(attempt.questionId);
    countAnswer(overall, attempt.isCorrect);
    const studentId = trackStudents ? attempt.studentId : undefined;
    if (studentId) participatingStudents.add(studentId);
    for (const id of new Set(attempt.knowledgeIds)) {
      const counts = tallies.get(id) ?? { ...emptyCounts(), latestSubmissionId: null };
      countAnswer(counts, attempt.isCorrect);
      counts.latestSubmissionId ??= attempt.submissionId;
      tallies.set(id, counts);
      if (studentId) {
        const students = studentsByPoint.get(id) ?? new Map<string, boolean>();
        students.set(studentId, attempt.isCorrect !== null || students.get(studentId) === true);
        studentsByPoint.set(id, students);
      }
    }
  }

  const points = Array.from(tallies, ([id, counts]): KnowledgeProgress => {
    // 001 → 002 answers carry the old unit ID as their original knowledge tag.
    const unit = unitByPoint.get(id) ?? unitsById.get(id);
    return {
      ...withAccuracy(counts),
      id,
      title: titles.get(id) ?? sectionTitles.get(id) ?? unitsById.get(id)?.title ?? id,
      unitId: unit?.id ?? null,
      unitTitle: unit?.title ?? null,
      status: !counts.attemptCount
        ? 'NO_ATTEMPTS'
        : counts.gradedCount < minimumGradedCount
          ? 'INSUFFICIENT_EVIDENCE'
          : 'ENOUGH_EVIDENCE',
      latestSubmissionId: counts.latestSubmissionId,
    };
  });
  const profile: StudentProgress = {
    submissionCount,
    minimumGradedCount,
    overall: withAccuracy(overall),
    points,
  };
  return { profile, participatingStudents, studentsByPoint };
}
