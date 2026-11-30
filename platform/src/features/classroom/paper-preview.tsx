'use client';
import { MathText } from '@/shared/ui/common';
import { QuestionContent, QuestionStructure } from '@/features/practice/question-renderer';
import type { TaskPaper } from '@/shared/contracts/paper';
export function PaperSheet({ paper }: { paper: TaskPaper }) {
  return (
    <section
      className="paper-sheet"
      aria-label={paper.edition === 'student' ? '学生版试卷' : '解析版试卷'}
    >
      <header className="paper-sheet-header">
        <span>{paper.edition === 'student' ? '学生版 · 仅题目' : '教师参考 · 答案与解析'}</span>
        <h2>{paper.title || '未命名试卷'}</h2>
        <p>共 {paper.questions.length} 题</p>
        {paper.edition === 'student' && (
          <p>姓名：____________　班级：____________　日期：____________</p>
        )}
      </header>
      {paper.questions.map((q, i) => (
        <article className="paper-question" key={`${q.question.id}:${q.question.version}`}>
          <h3>第 {i + 1} 题</h3>
          <QuestionContent question={q.question} />
          <QuestionStructure question={q.question} />
          {paper.edition === 'analysis' && q.reference ? (
            <div className="paper-reference">
              <h4>参考答案</h4>
              <MathText>{q.reference.answerText}</MathText>
              <h4>解析</h4>
              <MathText>{q.reference.explanation}</MathText>
            </div>
          ) : (
            <div className={`paper-answer-space ${'parts' in q.question ? 'written' : ''}`}>
              作答：
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
