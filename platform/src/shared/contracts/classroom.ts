import type { GradingStatus, Subject, SubmissionDetail } from './learning';
import type { ProgressCounts, ProgressOverview } from './progress';

export interface ClassroomStudentSubmission {
  classroomName: string;
  taskTitle: string;
  student: { studentId: string; username: string };
  result: SubmissionDetail;
}

export interface ClassroomSummary {
  id: string;
  name: string;
  memberCount: number;
}

export interface TeacherClassroom extends ClassroomSummary {
  joinCode: string;
}

export interface ClassroomMember {
  studentId: string;
  username: string;
  joinedAt: string;
}

export interface ClassroomMemberProgress {
  classroomName: string;
  student: Pick<ClassroomMember, 'studentId' | 'username'>;
  progress: ProgressOverview;
}

type ClassroomProgressPoint = Omit<ProgressOverview['points'][number], 'status'> & {
  studentCount: number;
  gradedStudentCount: number;
};

export interface ClassroomProgress {
  classroomName: string;
  memberCount: number;
  participatingCount: number;
  submissionCount: number;
  overall: ProgressCounts;
  points: ClassroomProgressPoint[];
  weakPoints: ClassroomProgressPoint[];
  weakPointCriteria: {
    minimumGradedCount: number;
    minimumGradedStudents: number;
    accuracyBelow: number;
  };
  eligiblePointCount: number;
}

export interface ClassroomTask {
  id: string;
  title: string;
  publishedAt: string;
}

export interface StudentClassroomTask extends ClassroomTask {
  classroomName: string;
  subject: Subject;
  practiceId: string | null;
  submissionId: string | null;
}

export interface ClassroomDetail {
  classroom: TeacherClassroom;
  members: ClassroomMember[];
  tasks: ClassroomTask[];
}

export interface TaskStudentStatus {
  studentId: string;
  username: string;
  status: GradingStatus | 'NOT_SUBMITTED';
  score: number | null;
  submittedAt: string | null;
}

export interface TaskKnowledgeStatus {
  id: string;
  title: string;
  gradedCount: number;
  correctCount: number;
  accuracy: number | null;
}

export interface ClassroomTaskReport {
  classroom: ClassroomSummary;
  task: ClassroomTask;
  questionCount: number;
  counts: {
    expected: number;
    submitted: number;
    missing: number;
    pending: number;
    scored: number;
    averageScore: number | null;
  };
  students: TaskStudentStatus[];
  knowledgePoints: TaskKnowledgeStatus[];
}
