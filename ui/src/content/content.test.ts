import { describe, expect, it } from 'vitest';
import { GLOSSARY } from './glossary';
import { QUESTIONS } from './quizzes';
import { TOOLS } from './tools';
import { ACCEPTANCE, IMPLEMENTED } from './about';
import { NOT_EXERCISED } from './notExercised';

describe('term glossary content', () => {
  it('has at least 12 terms, each with a term, a definition and a location', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(12);
    for (const item of GLOSSARY) {
      expect(item.term.trim()).not.toBe('');
      expect(item.definition.trim()).not.toBe('');
      expect(item.location.trim()).not.toBe('');
    }
  });

  it('has unique terms', () => {
    const terms = GLOSSARY.map((g) => g.term);
    expect(new Set(terms).size).toBe(terms.length);
  });
});

describe('Check My Understanding content', () => {
  it('has at least 7 questions with four options each', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(7);
    for (const q of QUESTIONS) expect(q.options).toHaveLength(4);
  });

  it('has exactly one correct answer index inside the options, and an explanation', () => {
    for (const q of QUESTIONS) {
      const correctIndexes = q.options.map((_, i) => i).filter((i) => i === q.answer);
      expect(correctIndexes).toHaveLength(1);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
      expect(q.explanation.trim()).not.toBe('');
    }
  });

  it('gives no two options the same text, so one answer is unambiguous', () => {
    for (const q of QUESTIONS) expect(new Set(q.options).size).toBe(q.options.length);
  });
});

describe('content rules', () => {
  it('lists no Azure, Redis, OpenTelemetry or LangChain entries (none are used)', () => {
    const names = TOOLS.map((t) => `${t.name} ${t.role} ${t.where}`).join('\n');
    expect(names).not.toMatch(/azure/i);
    expect(names).not.toMatch(/redis/i);
    expect(names).not.toMatch(/opentelemetry/i);
    expect(names).not.toMatch(/langchain/i);
  });

  it('quotes the README Not exercised list in full', () => {
    expect(NOT_EXERCISED.length).toBe(9);
  });

  it('gives every acceptance criterion a status and evidence', () => {
    expect(ACCEPTANCE.length).toBeGreaterThanOrEqual(4);
    for (const row of ACCEPTANCE) {
      expect(row.status).toMatch(/Met \(offline\)|Partly met|Not run/);
      expect(row.evidence.trim()).not.toBe('');
    }
    expect(IMPLEMENTED.length).toBeGreaterThan(0);
  });
});
