import { useState } from 'react';
import { Card, PageHeader } from '../../components/ui';
import { QUESTIONS } from '../../content/quizzes';

/**
 * Check My Understanding. Each question has four options and one correct answer.
 * Picking an option shows whether it is right and why. The score appears when every question is answered.
 */
export function LearnPage() {
  const [picked, setPicked] = useState<Record<string, number>>({});
  const answered = Object.keys(picked).length;
  const correct = QUESTIONS.filter((q) => picked[q.id] === q.answer).length;

  return (
    <>
      <PageHeader
        title="Check My Understanding"
        subtitle={`${QUESTIONS.length} questions on this project's code and README. Pick one answer per question.`}
      />
      <div className="quiz-progress" role="progressbar" aria-valuemin={0} aria-valuemax={QUESTIONS.length} aria-valuenow={answered} aria-label="Questions answered">
        <div className="quiz-progress-fill" style={{ width: `${(answered / QUESTIONS.length) * 100}%` }} />
      </div>
      <p className="small muted" role="status">
        {answered === QUESTIONS.length ? `Score: ${correct} of ${QUESTIONS.length}` : `${answered} of ${QUESTIONS.length} answered`}
      </p>

      {QUESTIONS.map((q, index) => {
        const choice = picked[q.id];
        const done = choice !== undefined;
        return (
          <Card key={q.id} className="quiz-card" delay={Math.min(index, 8) * 50} title={`${index + 1}. ${q.question}`}>
            <ul className="option-list" aria-label={`Options for question ${index + 1}`}>
              {q.options.map((option, optionIndex) => {
                const isCorrect = optionIndex === q.answer;
                const isPicked = choice === optionIndex;
                let cls = 'option';
                if (done && isCorrect) cls += ' option-correct';
                if (done && isPicked && !isCorrect) cls += ' option-wrong';
                return (
                  <li key={option}>
                    <button
                      type="button"
                      className={cls}
                      aria-pressed={isPicked}
                      disabled={done}
                      onClick={() => setPicked((p) => ({ ...p, [q.id]: optionIndex }))}
                    >
                      <span className="option-letter">{String.fromCharCode(65 + optionIndex)}</span>
                      <span>{option}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {done && (
              <p className="explain small" role="status">
                <strong>{choice === q.answer ? 'Correct.' : 'Not quite.'}</strong> {q.explanation}
              </p>
            )}
          </Card>
        );
      })}
    </>
  );
}
