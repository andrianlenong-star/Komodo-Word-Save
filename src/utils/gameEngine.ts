import type {
  GameMode,
  KomodoEmotion,
  QuestionItem,
  ScoringRules,
} from '../types/index';

export const DEFAULT_SCORING_RULES: ScoringRules = {
  correctLetterPoints: 10,
  completeWordBonus: 50,
  completePhraseBonus: 100,
  noMistakeBonus: 30,
  timeBonusPerSecond: 1,
};

export interface WordSlot {
  char: string;
  isLetter: boolean;
  revealed: boolean;
}

export interface QuestionOutcome {
  questionId: string;
  solved: boolean;
  attemptsUsed: number;
  wrongLetters: string[];
  correctLetters: string[];
  scoreEarned: number;
  timeRemaining: number;
}

export interface RescueGameState {
  questions: QuestionItem[];
  currentIndex: number;
  currentAnswerUpper: string;
  guessedLetters: string[];
  wrongLetters: string[];
  maxAttempts: number;
  remainingAttempts: number;
  timeRemaining: number;
  totalScore: number;
  lastQuestionScore: number;
  hintsUsedInQuestion: number;
  status: 'playing' | 'question_won' | 'question_lost' | 'completed';
  emotion: KomodoEmotion;
  outcomes: QuestionOutcome[];
  scoringRules: ScoringRules;
  mode: GameMode;
}

const ASCII_LETTER_RE = /^[A-Z]$/;

export function normalizeAnswer(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

export function extractUniqueLetters(answer: string): string[] {
  const normalized = normalizeAnswer(answer);
  const set = new Set<string>();
  for (const ch of normalized) {
    if (ASCII_LETTER_RE.test(ch)) {
      set.add(ch);
    }
  }
  return Array.from(set);
}

export function buildWordSlots(answer: string, guessedLetters: string[]): WordSlot[] {
  const normalized = normalizeAnswer(answer);
  const guessed = new Set(guessedLetters.map((l) => l.toUpperCase()));
  return Array.from(normalized).map((char) => {
    const isLetter = ASCII_LETTER_RE.test(char);
    return {
      char,
      isLetter,
      revealed: !isLetter || guessed.has(char),
    };
  });
}

export function isWordSolved(answer: string, guessedLetters: string[]): boolean {
  const uniqueLetters = extractUniqueLetters(answer);
  if (uniqueLetters.length === 0) return false;
  const guessed = new Set(guessedLetters.map((l) => l.toUpperCase()));
  return uniqueLetters.every((letter) => guessed.has(letter));
}

export function isPhraseAnswer(answer: string): boolean {
  return normalizeAnswer(answer).includes(' ');
}

export function createRescueGame(
  questions: QuestionItem[],
  options?: {
    maxAttempts?: number;
    scoringRules?: Partial<ScoringRules>;
    mode?: GameMode;
    shuffle?: boolean;
  },
): RescueGameState {
  if (!questions || questions.length === 0) {
    throw new Error('Minimal satu soal diperlukan untuk memulai permainan.');
  }
  const pool = options?.shuffle ? [...questions].sort(() => Math.random() - 0.5) : [...questions];
  const first = pool[0];
  const maxAttempts = options?.maxAttempts ?? first.allowedAttempts ?? 4;
  return {
    questions: pool,
    currentIndex: 0,
    currentAnswerUpper: normalizeAnswer(first.hiddenAnswer),
    guessedLetters: [],
    wrongLetters: [],
    maxAttempts,
    remainingAttempts: maxAttempts,
    timeRemaining: first.timeLimitSeconds || 60,
    totalScore: 0,
    lastQuestionScore: 0,
    hintsUsedInQuestion: 0,
    status: 'playing',
    emotion: 'idle',
    outcomes: [],
    scoringRules: {
      ...DEFAULT_SCORING_RULES,
      ...(options?.scoringRules ?? {}),
    },
    mode: options?.mode ?? first.gameMode ?? 'classic',
  };
}

export function countLetterOccurrences(answer: string, letter: string): number {
  const upper = letter.toUpperCase();
  let count = 0;
  for (const ch of normalizeAnswer(answer)) {
    if (ch === upper) count++;
  }
  return count;
}

export function calculateQuestionCompletionBonus(
  answer: string,
  wrongCount: number,
  timeRemaining: number,
  hintsUsed: number,
  rules: ScoringRules,
): number {
  const baseBonus = isPhraseAnswer(answer)
    ? rules.completePhraseBonus
    : rules.completeWordBonus;
  const cleanBonus = wrongCount === 0 && hintsUsed === 0 ? rules.noMistakeBonus : 0;
  const timeBonus = Math.max(0, Math.floor(timeRemaining * rules.timeBonusPerSecond));
  return baseBonus + cleanBonus + timeBonus;
}

export function guessLetter(
  state: RescueGameState,
  rawLetter: string,
): { state: RescueGameState; result: 'correct' | 'wrong' | 'duplicate' | 'ignored' } {
  if (state.status !== 'playing') {
    return { state, result: 'ignored' };
  }
  const letter = rawLetter.trim().toUpperCase();
  if (!ASCII_LETTER_RE.test(letter)) {
    return { state, result: 'ignored' };
  }
  if (state.guessedLetters.includes(letter)) {
    return { state, result: 'duplicate' };
  }

  const nextGuessed = [...state.guessedLetters, letter];
  const occurrences = countLetterOccurrences(state.currentAnswerUpper, letter);
  const currentQuestion = state.questions[state.currentIndex];

  if (occurrences > 0) {
    const letterPoints = occurrences * state.scoringRules.correctLetterPoints;
    const solved = isWordSolved(state.currentAnswerUpper, nextGuessed);
    if (solved) {
      const bonus = calculateQuestionCompletionBonus(
        state.currentAnswerUpper,
        state.wrongLetters.length,
        state.timeRemaining,
        state.hintsUsedInQuestion,
        state.scoringRules,
      );
      const earned = letterPoints + bonus;
      const outcome: QuestionOutcome = {
        questionId: currentQuestion.id,
        solved: true,
        attemptsUsed: state.wrongLetters.length,
        wrongLetters: state.wrongLetters,
        correctLetters: nextGuessed.filter((l) => !state.wrongLetters.includes(l)),
        scoreEarned: state.lastQuestionScore + earned,
        timeRemaining: state.timeRemaining,
      };
      return {
        result: 'correct',
        state: {
          ...state,
          guessedLetters: nextGuessed,
          totalScore: state.totalScore + earned,
          lastQuestionScore: state.lastQuestionScore + earned,
          status: 'question_won',
          emotion: 'victory',
          outcomes: [...state.outcomes, outcome],
        },
      };
    }

    return {
      result: 'correct',
      state: {
        ...state,
        guessedLetters: nextGuessed,
        totalScore: state.totalScore + letterPoints,
        lastQuestionScore: state.lastQuestionScore + letterPoints,
        emotion: 'happy',
      },
    };
  }

  const nextWrong = [...state.wrongLetters, letter];
  const nextRemaining = Math.max(0, state.remainingAttempts - 1);

  if (nextRemaining === 0) {
    const outcome: QuestionOutcome = {
      questionId: currentQuestion.id,
      solved: false,
      attemptsUsed: nextWrong.length,
      wrongLetters: nextWrong,
      correctLetters: nextGuessed.filter((l) => !nextWrong.includes(l)),
      scoreEarned: state.lastQuestionScore,
      timeRemaining: state.timeRemaining,
    };
    return {
      result: 'wrong',
      state: {
        ...state,
        guessedLetters: nextGuessed,
        wrongLetters: nextWrong,
        remainingAttempts: 0,
        status: 'question_lost',
        emotion: 'defeat',
        outcomes: [...state.outcomes, outcome],
      },
    };
  }

  return {
    result: 'wrong',
    state: {
      ...state,
      guessedLetters: nextGuessed,
      wrongLetters: nextWrong,
      remainingAttempts: nextRemaining,
      emotion: nextRemaining === 1 ? 'worried' : 'encouraging',
    },
  };
}

export function useHintLetter(state: RescueGameState): {
  state: RescueGameState;
  revealedLetter: string | null;
} {
  if (state.status !== 'playing') {
    return { state, revealedLetter: null };
  }
  const unique = extractUniqueLetters(state.currentAnswerUpper);
  const unrevealed = unique.filter((l) => !state.guessedLetters.includes(l));
  if (unrevealed.length === 0) {
    return { state, revealedLetter: null };
  }
  const picked = unrevealed[0];
  const nextGuessed = [...state.guessedLetters, picked];
  const solved = isWordSolved(state.currentAnswerUpper, nextGuessed);
  const currentQuestion = state.questions[state.currentIndex];

  if (solved) {
    const bonus = calculateQuestionCompletionBonus(
      state.currentAnswerUpper,
      state.wrongLetters.length,
      state.timeRemaining,
      state.hintsUsedInQuestion + 1,
      state.scoringRules,
    );
    const outcome: QuestionOutcome = {
      questionId: currentQuestion.id,
      solved: true,
      attemptsUsed: state.wrongLetters.length,
      wrongLetters: state.wrongLetters,
      correctLetters: nextGuessed.filter((l) => !state.wrongLetters.includes(l)),
      scoreEarned: state.lastQuestionScore + bonus,
      timeRemaining: state.timeRemaining,
    };
    return {
      revealedLetter: picked,
      state: {
        ...state,
        guessedLetters: nextGuessed,
        hintsUsedInQuestion: state.hintsUsedInQuestion + 1,
        totalScore: state.totalScore + bonus,
        lastQuestionScore: state.lastQuestionScore + bonus,
        status: 'question_won',
        emotion: 'learning',
        outcomes: [...state.outcomes, outcome],
      },
    };
  }

  return {
    revealedLetter: picked,
    state: {
      ...state,
      guessedLetters: nextGuessed,
      hintsUsedInQuestion: state.hintsUsedInQuestion + 1,
      emotion: 'thinking',
    },
  };
}

export function tickTimer(state: RescueGameState, elapsedSeconds = 1): RescueGameState {
  if (state.status !== 'playing') return state;
  const nextTime = Math.max(0, state.timeRemaining - elapsedSeconds);
  if (nextTime === 0) {
    const currentQuestion = state.questions[state.currentIndex];
    const outcome: QuestionOutcome = {
      questionId: currentQuestion.id,
      solved: false,
      attemptsUsed: state.wrongLetters.length,
      wrongLetters: state.wrongLetters,
      correctLetters: state.guessedLetters.filter((l) => !state.wrongLetters.includes(l)),
      scoreEarned: state.lastQuestionScore,
      timeRemaining: 0,
    };
    return {
      ...state,
      timeRemaining: 0,
      status: 'question_lost',
      emotion: 'defeat',
      outcomes: [...state.outcomes, outcome],
    };
  }
  return {
    ...state,
    timeRemaining: nextTime,
  };
}

export function skipCurrentQuestion(state: RescueGameState): RescueGameState {
  if (state.status !== 'playing') return state;
  const currentQuestion = state.questions[state.currentIndex];
  const outcome: QuestionOutcome = {
    questionId: currentQuestion.id,
    solved: false,
    attemptsUsed: state.wrongLetters.length,
    wrongLetters: state.wrongLetters,
    correctLetters: state.guessedLetters.filter((l) => !state.wrongLetters.includes(l)),
    scoreEarned: state.lastQuestionScore,
    timeRemaining: state.timeRemaining,
  };
  return advanceToNextQuestion({
    ...state,
    outcomes: [...state.outcomes, outcome],
  });
}

export function advanceToNextQuestion(state: RescueGameState): RescueGameState {
  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.questions.length) {
    return {
      ...state,
      status: 'completed',
      emotion: 'victory',
    };
  }
  const nextQ = state.questions[nextIndex];
  const maxAttempts = nextQ.allowedAttempts || state.maxAttempts || 4;
  return {
    ...state,
    currentIndex: nextIndex,
    currentAnswerUpper: normalizeAnswer(nextQ.hiddenAnswer),
    guessedLetters: [],
    wrongLetters: [],
    maxAttempts,
    remainingAttempts: maxAttempts,
    timeRemaining: nextQ.timeLimitSeconds || 60,
    lastQuestionScore: 0,
    hintsUsedInQuestion: 0,
    status: 'playing',
    emotion: 'idle',
  };
}

export function setKomodoEmotion(state: RescueGameState, emotion: KomodoEmotion): RescueGameState {
  return { ...state, emotion };
}

export function getAccuracyPercentage(outcomes: QuestionOutcome[]): number {
  if (outcomes.length === 0) return 0;
  const solvedCount = outcomes.filter((o) => o.solved).length;
  return Math.round((solvedCount / outcomes.length) * 100);
}
