import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LearnPage } from './LearnPage';
import { QUESTIONS } from '../../content/quizzes';

describe('LearnPage (Check My Understanding)', () => {
  it('renders every question with four options', () => {
    render(<MemoryRouter><LearnPage /></MemoryRouter>);
    expect(screen.getAllByRole('list', { name: /Options for question/ })).toHaveLength(QUESTIONS.length);
    for (const q of QUESTIONS) expect(screen.getByText(new RegExp(q.question.slice(0, 30)))).toBeTruthy();
  });

  it('marks a wrong pick and reveals the correct answer and explanation, then scores', () => {
    render(<MemoryRouter><LearnPage /></MemoryRouter>);
    const first = QUESTIONS[0];
    const list = screen.getByRole('list', { name: 'Options for question 1' });
    const wrong = [0, 1, 2, 3].find((i) => i !== first.answer) as number;
    fireEvent.click(list.querySelectorAll('button')[wrong]);
    expect(list.querySelectorAll('button')[wrong].className).toContain('option-wrong');
    expect(list.querySelectorAll('button')[first.answer].className).toContain('option-correct');
    expect(screen.getByText('Not quite.')).toBeTruthy();
    expect(screen.getByText(first.explanation)).toBeTruthy();

    for (let i = 1; i < QUESTIONS.length; i += 1) {
      const q = QUESTIONS[i];
      const options = screen.getByRole('list', { name: `Options for question ${i + 1}` }).querySelectorAll('button');
      fireEvent.click(options[q.answer]);
    }
    expect(screen.getByText(`Score: ${QUESTIONS.length - 1} of ${QUESTIONS.length}`)).toBeTruthy();
  });
});
