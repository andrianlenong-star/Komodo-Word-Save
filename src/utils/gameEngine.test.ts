import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceToNextQuestion,
  buildWordSlots,
  createRescueGame,
  guessLetter,
  skipCurrentQuestion,
  tickTimer,
  useHintLetter,
} from './gameEngine';
import type { QuestionItem } from '../types/index';

const sampleQuestions: QuestionItem[] = [
  {
    id: 'q1',
    title: 'Idiom Kerja Keras',
    hiddenAnswer: 'BANTING TULANG',
    category: 'Idiom',
    subjectId: 'sub-bindo',
    gradeLevel: 5,
    difficulty: 'sedang',
    clue: 'Ungkapan yang berarti seseorang sangat rajin bekerja.',
    explanation: 'Banting tulang berarti bekerja keras.',
    learningObjective: 'Memahami idiom',
    points: 100,
    timeLimitSeconds: 60,
    allowedAttempts: 4,
    gameMode: 'phrase',
    creatorId: 't1',
    isPublic: true,
    status: 'published',
    createdAt: '2026-01-01',
  },
  {
    id: 'q2',
    title: 'Ibu Kota',
    hiddenAnswer: 'KOMODO',
    category: 'Fauna',
    subjectId: 'sub-ipas',
    gradeLevel: 4,
    difficulty: 'mudah',
    clue: 'Kadal purba raksasa asli dari Nusa Tenggara Timur.',
    explanation: 'Komodo adalah satwa endemik Indonesia.',
    learningObjective: 'Mengenal fauna Indonesia',
    points: 80,
    timeLimitSeconds: 45,
    allowedAttempts: 4,
    gameMode: 'classic',
    creatorId: 't1',
    isPublic: true,
    status: 'published',
    createdAt: '2026-01-01',
  },
];

test('buildWordSlots reveals spaces automatically and masks letters', () => {
  const slots = buildWordSlots('BANTING TULANG', ['A', 'N']);
  assert.equal(slots.length, 14);
  assert.equal(slots[7].char, ' ');
  assert.equal(slots[7].revealed, true);
  assert.equal(slots[1].char, 'A');
  assert.equal(slots[1].revealed, true);
  assert.equal(slots[0].char, 'B');
  assert.equal(slots[0].revealed, false);
});

test('guessLetter handles correct, duplicate, and wrong guesses accurately', () => {
  let state = createRescueGame([sampleQuestions[1]], { maxAttempts: 4 });

  const g1 = guessLetter(state, 'O');
  assert.equal(g1.result, 'correct');
  assert.equal(g1.state.totalScore, 30); // 3 occurrences of O * 10
  assert.equal(g1.state.emotion, 'happy');
  state = g1.state;

  const dup = guessLetter(state, 'o');
  assert.equal(dup.result, 'duplicate');
  assert.equal(dup.state.totalScore, 30);

  const w1 = guessLetter(state, 'Z');
  assert.equal(w1.result, 'wrong');
  assert.equal(w1.state.remainingAttempts, 3);
  assert.equal(w1.state.emotion, 'angry');
  state = w1.state;

  const w2 = guessLetter(state, 'Q');
  assert.equal(w2.result, 'wrong');
  assert.equal(w2.state.remainingAttempts, 2);
  assert.equal(w2.state.emotion, 'angry');
  state = w2.state;

  // Complete remaining letters K, M, D
  state = guessLetter(state, 'K').state;
  state = guessLetter(state, 'M').state;
  const win = guessLetter(state, 'D');
  assert.equal(win.state.status, 'question_won');
  assert.equal(win.state.emotion, 'victory');
  assert.equal(win.state.outcomes.length, 1);
  assert.equal(win.state.outcomes[0].solved, true);
});

test('losing all 4 attempts transitions cleanly to question_lost with defeat emotion', () => {
  let state = createRescueGame([sampleQuestions[1]], { maxAttempts: 4 });
  for (const ch of ['Z', 'X', 'Q', 'W']) {
    state = guessLetter(state, ch).state;
  }
  assert.equal(state.remainingAttempts, 0);
  assert.equal(state.status, 'question_lost');
  assert.equal(state.emotion, 'defeat');
});

test('hint, timer, skip, and level progression work end-to-end', () => {
  let state = createRescueGame(sampleQuestions, { maxAttempts: 4 });
  const hinted = useHintLetter(state);
  assert.equal(hinted.revealedLetter, 'B');
  assert.equal(hinted.state.hintsUsedInQuestion, 1);
  assert.equal(hinted.state.emotion, 'thinking');

  state = tickTimer(hinted.state, 10);
  assert.equal(state.timeRemaining, 50);

  state = skipCurrentQuestion(state);
  assert.equal(state.currentIndex, 1);
  assert.equal(state.currentAnswerUpper, 'KOMODO');
  assert.equal(state.status, 'playing');

  state = advanceToNextQuestion(state);
  assert.equal(state.status, 'completed');
});
