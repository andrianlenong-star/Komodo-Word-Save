import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Heart,
  HelpCircle,
  Lightbulb,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AdventureEnvironment,
  GameConfig,
  GameMode,
  QuestionItem,
  UserProfile,
} from '../../types/index';
import {
  advanceToNextQuestion,
  buildWordSlots,
  createRescueGame,
  getAccuracyPercentage,
  guessLetter,
  skipCurrentQuestion,
  tickTimer,
  useHintLetter,
  type RescueGameState,
} from '../../utils/gameEngine';
import { api } from '../../services/api';
import { soundEngine } from '../../services/audio';
import { KomodoStage3D } from './komodo3d/KomodoStage3D';
import { PictureClueSvg } from './PictureClueSvg';

interface WordRescueGameProps {
  questions: QuestionItem[];
  gameConfig?: GameConfig | null;
  initialMode?: GameMode;
  initialEnvironment?: AdventureEnvironment;
  currentUser?: UserProfile | null;
  onExit: () => void;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const MODE_LABELS: Record<GameMode, string> = {
  classic: 'Tebak Kata Klasik',
  phrase: 'Tebak Frasa & Kalimat',
  picture: 'Tebak Gambar',
  definition: 'Tantangan Definisi',
  synonym: 'Tantangan Sinonim',
  antonym: 'Tantangan Antonim',
  sentence: 'Lengkapi Kalimat',
  english_vocab: 'Kosakata English',
  team_battle: 'Pertarungan Tim',
  daily_challenge: 'Tantangan Harian',
};

const ENVIRONMENT_LABELS: Record<AdventureEnvironment, string> = {
  komodo_island: 'Pulau Komodo',
  tropical_forest: 'Hutan Tropis',
  ancient_temple: 'Candi Kuno',
  underwater_world: 'Dunia Bawah Laut',
  mountain_adventure: 'Petualangan Gunung',
  space_exploration: 'Jelajah Antariksa',
};

export const WordRescueGame: React.FC<WordRescueGameProps> = ({
  questions,
  gameConfig,
  initialMode,
  initialEnvironment,
  currentUser,
  onExit,
}) => {
  const mode: GameMode = initialMode ?? gameConfig?.gameMode ?? 'classic';
  const [environment, setEnvironment] = useState<AdventureEnvironment>(
    initialEnvironment ?? gameConfig?.environment ?? 'komodo_island',
  );
  const [lowGraphics, setLowGraphics] = useState(false);
  const [sfxOn, setSfxOn] = useState(gameConfig?.soundEnabled ?? true);
  const [musicOn, setMusicOn] = useState(gameConfig?.musicEnabled ?? false);
  const [paused, setPaused] = useState(false);
  const [teamScores, setTeamScores] = useState({ timKomodo: 0, timGaruda: 0 });
  const [activeTeam, setActiveTeam] = useState<'timKomodo' | 'timGaruda'>('timKomodo');

  const [gameState, setGameState] = useState<RescueGameState>(() =>
    createRescueGame(questions, {
      maxAttempts: gameConfig?.allowedAttempts ?? 4,
      scoringRules: gameConfig?.scoringRules,
      mode,
    }),
  );

  const [verifiedSummary, setVerifiedSummary] = useState<{
    verifiedScore: number;
    accuracy: number;
    newlyUnlocked: string[];
  } | null>(null);
  const submittedRef = useRef(false);

  const currentQuestion = gameState.questions[gameState.currentIndex];
  const slots = useMemo(
    () => buildWordSlots(gameState.currentAnswerUpper, gameState.guessedLetters),
    [gameState.currentAnswerUpper, gameState.guessedLetters],
  );

  // Split slots into words so phrases wrap naturally between words
  const wordGroups = useMemo(() => {
    const groups: Array<typeof slots> = [];
    let current: typeof slots = [];
    for (const s of slots) {
      if (s.char === ' ') {
        if (current.length > 0) groups.push(current);
        current = [];
      } else {
        current.push(s);
      }
    }
    if (current.length > 0) groups.push(current);
    return groups;
  }, [slots]);

  // Sync body state for accessibility & automated checks
  useEffect(() => {
    if (gameState.status === 'completed') {
      document.body.dataset.state = 'gameover';
    } else if (paused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
    return () => {
      document.body.dataset.state = 'title';
      soundEngine.stopBackgroundLoop();
    };
  }, [gameState.status, paused]);

  useEffect(() => {
    soundEngine.setSfxEnabled(sfxOn);
  }, [sfxOn]);

  useEffect(() => {
    soundEngine.setMusicEnabled(musicOn && !paused && gameState.status !== 'completed');
  }, [musicOn, paused, gameState.status]);

  // Timer tick every 1 second while playing
  useEffect(() => {
    if (paused || gameState.status !== 'playing') return;
    const id = window.setInterval(() => {
      setGameState((prev) => tickTimer(prev, 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, gameState.status]);

  // Submit verified run to backend when completed
  useEffect(() => {
    if (gameState.status !== 'completed' || submittedRef.current) return;
    submittedRef.current = true;
    soundEngine.playVictory();
    api
      .submitRun({
        gameId: gameConfig?.id,
        subjectId: gameConfig?.subjectId ?? currentQuestion?.subjectId,
        outcomes: gameState.outcomes,
      })
      .then((res) => {
        setVerifiedSummary({
          verifiedScore: res.verifiedScore,
          accuracy: res.accuracy,
          newlyUnlocked: res.newlyUnlocked,
        });
      })
      .catch(() => {
        // Guest play or offline: show local summary gracefully
      });
  }, [gameState.status, gameState.outcomes, gameConfig, currentQuestion]);

  const handleGuess = useCallback(
    (letter: string) => {
      if (paused || gameState.status !== 'playing') return;
      setGameState((prev) => {
        const beforeScore = prev.totalScore;
        const { state: next, result } = guessLetter(prev, letter);
        if (result === 'correct') {
          if (next.status === 'question_won') {
            soundEngine.playVictory();
          } else {
            soundEngine.playCorrectLetter();
          }
          if (mode === 'team_battle') {
            const delta = next.totalScore - beforeScore;
            setTeamScores((ts) => ({
              ...ts,
              [activeTeam]: ts[activeTeam] + delta,
            }));
          }
        } else if (result === 'wrong') {
          if (next.status === 'question_lost') {
            soundEngine.playDefeat();
          } else {
            soundEngine.playWrongLetter();
          }
          if (mode === 'team_battle') {
            setActiveTeam((t) => (t === 'timKomodo' ? 'timGaruda' : 'timKomodo'));
          }
        }
        return next;
      });
    },
    [paused, gameState.status, mode, activeTeam],
  );

  const handleNext = useCallback(() => {
    setGameState((prev) => advanceToNextQuestion(prev));
    if (mode === 'team_battle') {
      setActiveTeam((t) => (t === 'timKomodo' ? 'timGaruda' : 'timKomodo'));
    }
  }, [mode]);

  const handleHint = () => {
    if (paused || gameState.status !== 'playing') return;
    if (gameConfig && !gameConfig.allowHints) return;
    soundEngine.playHint();
    setGameState((prev) => useHintLetter(prev).state);
  };

  const handleSkip = () => {
    if (paused || gameState.status !== 'playing') return;
    if (gameConfig && !gameConfig.allowSkip) return;
    setGameState((prev) => skipCurrentQuestion(prev));
  };

  const handleRestart = () => {
    submittedRef.current = false;
    setVerifiedSummary(null);
    setTeamScores({ timKomodo: 0, timGaruda: 0 });
    setPaused(false);
    setGameState(
      createRescueGame(questions, {
        maxAttempts: gameConfig?.allowedAttempts ?? 4,
        scoringRules: gameConfig?.scoringRules,
        mode,
      }),
    );
  };

  // Physical keyboard support (A-Z to guess, Enter for next, Escape to pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'Escape') {
        setPaused((p) => !p);
        return;
      }
      if (e.key === 'Enter' && (gameState.status === 'question_won' || gameState.status === 'question_lost')) {
        handleNext();
        return;
      }
      if (/^[a-zA-Z]$/.test(e.key) && gameState.status === 'playing' && !paused) {
        handleGuess(e.key.toUpperCase());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGuess, handleNext, gameState.status, paused]);

  const komodoEmotion =
    gameState.status === 'question_won' || gameState.status === 'completed'
      ? 'learning'
      : gameState.emotion;

  const accuracyPct = getAccuracyPercentage(gameState.outcomes);

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#0F172A] flex flex-col">
      {/* Compact Game Top Bar in High-Contrast Deep Maritime Navy */}
      <header className="border-b border-[#0F1D33] bg-[#172A46] text-white px-4 py-3 sm:px-6 shadow-sm">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20 whitespace-nowrap transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Keluar
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-bold leading-tight text-white">
                {gameConfig?.title ?? 'Komodo Word Rescue'}
              </h1>
              <div className="text-xs font-medium text-[#FCD34D]">
                {MODE_LABELS[mode]} · Kelas {currentQuestion?.gradeLevel ?? 4} SD
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="env-select">
              Pilih Lingkungan 3D
            </label>
            <select
              id="env-select"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as AdventureEnvironment)}
              className="rounded-lg border border-white/20 bg-[#0F1D33] px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
            >
              {Object.entries(ENVIRONMENT_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setLowGraphics((v) => !v)}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap transition-colors"
              title="Beralih antara grafis 3D penuh dan mode hemat grafis"
            >
              {lowGraphics ? 'Aktifkan 3D' : 'Mode Ringan'}
            </button>

            <button
              type="button"
              onClick={() => setSfxOn((v) => !v)}
              aria-label={sfxOn ? 'Matikan efek suara' : 'Nyalakan efek suara'}
              className="rounded-lg border border-white/20 bg-white/10 p-2 text-white hover:bg-white/20 transition-colors"
            >
              {sfxOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMusicOn((v) => !v)}
              aria-label={musicOn ? 'Matikan musik latar' : 'Nyalakan musik latar'}
              className={`rounded-lg border px-2.5 py-2 text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                musicOn
                  ? 'border-[#F59E0B] bg-[#D97706] text-white'
                  : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Music className="h-4 w-4" />
              Musik
            </button>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Lanjutkan permainan' : 'Jeda permainan'}
              className="rounded-lg border border-[#F59E0B]/50 bg-[#C2410C] px-3 py-2 text-xs font-bold text-white hover:bg-[#9A3412] inline-flex items-center gap-1 transition-colors"
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? 'Lanjut' : 'Jeda'}
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Adventure Arena */}
      <main className="mx-auto flex w-full max-w-[1380px] flex-1 flex-col gap-4 p-4 sm:p-6">
        {mode === 'team_battle' && (
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#D4DCE8] bg-white p-3 shadow-xs">
            <div
              className={`rounded-lg px-4 py-2 transition-colors ${
                activeTeam === 'timKomodo'
                  ? 'bg-[#172A46] text-white'
                  : 'bg-[#EEF2F7] text-[#0F172A]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> Tim Komodo
                </span>
                {activeTeam === 'timKomodo' && <span className="text-[#FCD34D]">Giliran Aktif</span>}
              </div>
              <div className="text-xl font-bold tabular-nums">{teamScores.timKomodo} poin</div>
            </div>
            <div
              className={`rounded-lg px-4 py-2 transition-colors ${
                activeTeam === 'timGaruda'
                  ? 'bg-[#C2410C] text-white'
                  : 'bg-[#EEF2F7] text-[#0F172A]'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> Tim Garuda
                </span>
                {activeTeam === 'timGaruda' && <span className="text-[#FEF3C7]">Giliran Aktif</span>}
              </div>
              <div className="text-xl font-bold tabular-nums">{teamScores.timGaruda} poin</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
          {/* LEFT: 3D Komodo Mascot over Uploaded Tropical Cove */}
          <section className="lg:col-span-4 flex flex-col min-h-[300px] lg:min-h-[440px]">
            <KomodoStage3D
              emotion={komodoEmotion}
              environment={environment}
              lowGraphics={lowGraphics}
              className="flex-1 min-h-[300px]"
            />
          </section>

          {/* CENTER: Hidden Word Slots, Clue, Picture Clue, Explanation */}
          <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-[#D4DCE8] bg-white p-5 sm:p-6 shadow-sm">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#475569]">
                <span>
                  {currentQuestion?.subjectName || 'Pengetahuan'} · {currentQuestion?.category}
                </span>
                <span className="capitalize text-[#172A46]">
                  Kesulitan: {currentQuestion?.difficulty}
                </span>
              </div>

              {/* Clue Box */}
              <div className="mt-4 rounded-xl bg-[#EEF2F7] p-4 border border-[#D4DCE8]">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#172A46]">
                  <HelpCircle className="h-4 w-4 text-[#C2410C]" />
                  Petunjuk Soal
                </div>
                <p className="mt-1.5 text-base sm:text-lg font-bold leading-relaxed text-[#0F172A]">
                  {currentQuestion?.clue}
                </p>
              </div>

              {/* Picture Clue if available */}
              {currentQuestion?.imageKey && (
                <div className="mt-4">
                  <PictureClueSvg
                    imageKey={currentQuestion.imageKey}
                    category={currentQuestion.category}
                  />
                </div>
              )}

              {/* Letter Slots */}
              <div
                className="my-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3"
                data-testid="word-slots"
              >
                {wordGroups.map((word, wIdx) => {
                  const len = word.length;
                  const boxSizeClass =
                    len >= 10
                      ? 'h-10 w-8 sm:h-11 sm:w-9 text-base sm:text-lg'
                      : len >= 8
                        ? 'h-11 w-9 sm:h-12 sm:w-10 text-lg sm:text-xl'
                        : 'h-12 w-10 sm:h-14 sm:w-11 text-xl sm:text-2xl';
                  return (
                    <div
                      key={wIdx}
                      className={`flex ${len <= 13 ? 'flex-nowrap' : 'flex-wrap'} items-center justify-center gap-1 sm:gap-1.5`}
                    >
                      {word.map((slot, sIdx) => (
                        <div
                          key={`${wIdx}-${sIdx}`}
                          className={`flex ${boxSizeClass} items-center justify-center rounded-xl border-2 font-extrabold tabular-nums transition-all ${
                            slot.revealed
                              ? gameState.status === 'question_lost' &&
                                !gameState.guessedLetters.includes(slot.char)
                                ? 'animate-letter-pop border-[#D97706] bg-[#FFFBEB] text-[#92400E]'
                                : 'animate-letter-pop border-[#047857] bg-[#ECFDF5] text-[#064E3B] shadow-xs'
                              : 'border-[#CBD5E1] bg-[#F8FAFC] text-transparent'
                          }`}
                        >
                          {slot.revealed || gameState.status === 'question_lost' ? slot.char : '_'}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Win / Loss Educational Explanation */}
            {(gameState.status === 'question_won' || gameState.status === 'question_lost') && (
              <div
                className={`mt-2 rounded-xl border p-4 ${
                  gameState.status === 'question_won'
                    ? 'border-[#047857]/35 bg-[#ECFDF5]'
                    : 'border-[#D97706]/45 bg-[#FFFBEB]'
                }`}
                data-testid="question-feedback"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    className={`text-base font-extrabold ${
                      gameState.status === 'question_won' ? 'text-[#064E3B]' : 'text-[#78350F]'
                    }`}
                  >
                    {gameState.status === 'question_won'
                      ? `Tepat Sekali! (+${gameState.lastQuestionScore} poin)`
                      : `Kesempatan Habis — Jawaban: ${gameState.currentAnswerUpper}`}
                  </h2>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[#1E293B]">
                  {currentQuestion?.explanation}
                </p>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#172A46] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                  >
                    {gameState.currentIndex + 1 >= gameState.questions.length
                      ? 'Lihat Hasil Akhir'
                      : 'Soal Berikutnya'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* RIGHT: Score, Level, Attempts, Timer, Progress */}
          <aside className="lg:col-span-3 flex flex-col justify-between gap-4 rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-sm">
            <div className="space-y-4">
              <div className="rounded-xl bg-[#172A46] p-4 text-white shadow-xs">
                <div className="text-xs font-bold uppercase tracking-wider text-[#FCD34D]">
                  Total Skor
                </div>
                <div
                  className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-white"
                  data-testid="game-score"
                >
                  {gameState.totalScore}
                </div>
                {currentUser && (
                  <div className="mt-1 text-xs text-slate-300">
                    Petualang: {currentUser.displayName}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-3">
                  <div className="text-xs font-medium text-[#475569]">Level Soal</div>
                  <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#0F172A]">
                    {gameState.currentIndex + 1} / {gameState.questions.length}
                  </div>
                </div>
                <div className="rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-3">
                  <div className="text-xs font-medium text-[#475569]">Sisa Waktu</div>
                  <div
                    className={`mt-0.5 font-mono text-xl font-bold tabular-nums ${
                      gameState.timeRemaining <= 10 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                    }`}
                    data-testid="game-timer"
                  >
                    {gameState.timeRemaining}d
                  </div>
                </div>
              </div>

              {/* Remaining Attempts */}
              <div className="rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-3.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#172A46]">
                  <span>Kesempatan Tersisa</span>
                  <span className="font-mono tabular-nums" data-testid="remaining-attempts">
                    {gameState.remainingAttempts} / {gameState.maxAttempts}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  {Array.from({ length: gameState.maxAttempts }).map((_, idx) => {
                    const active = idx < gameState.remainingAttempts;
                    return (
                      <div
                        key={idx}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                          active
                            ? 'border-[#C2410C]/40 bg-[#FFF7ED] text-[#C2410C]'
                            : 'border-[#CBD5E1] bg-white text-slate-300'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${active ? 'fill-[#C2410C]' : ''}`} />
                      </div>
                    );
                  })}
                </div>
                {gameState.wrongLetters.length > 0 && (
                  <div className="mt-2 text-xs font-semibold text-[#B91C1C]">
                    Huruf meleset: {gameState.wrongLetters.join(', ')}
                  </div>
                )}
              </div>

              {/* Progress Bar */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-[#172A46]">
                  <span>Progres Petualangan</span>
                  <span className="tabular-nums text-[#B45309]">
                    {Math.round((gameState.outcomes.length / gameState.questions.length) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div
                    className="h-full rounded-full bg-[#D97706] transition-all duration-300"
                    style={{
                      width: `${Math.round(
                        (gameState.outcomes.length / gameState.questions.length) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-[#D4DCE8]">
              <button
                type="button"
                onClick={handleHint}
                disabled={
                  gameState.status !== 'playing' || (gameConfig ? !gameConfig.allowHints : false)
                }
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-2.5 text-sm font-bold text-[#78350F] hover:bg-[#FDE68A] disabled:opacity-45 transition-colors"
              >
                <Lightbulb className="h-4 w-4 text-[#B45309]" />
                Bantuan Huruf ({gameState.hintsUsedInQuestion})
              </button>
              {(gameConfig?.allowSkip ?? true) && (
                <button
                  type="button"
                  onClick={handleSkip}
                  disabled={gameState.status !== 'playing'}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#172A46] hover:bg-[#EEF2F7] disabled:opacity-45 transition-colors"
                >
                  <SkipForward className="h-4 w-4" />
                  Lewati Soal
                </button>
              )}
            </div>
          </aside>
        </div>

        {/* BOTTOM: Interactive A-Z Keyboard */}
        <section className="rounded-2xl border border-[#D4DCE8] bg-white p-4 sm:p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#475569]">
            <span>Pilih huruf pada layar atau tekan tombol A–Z di keyboard Anda</span>
            <span className="font-bold text-[#172A46]">
              Benar: +{gameState.scoringRules.correctLetterPoints} poin/huruf
            </span>
          </div>
          <div className="grid grid-cols-7 gap-2 sm:grid-cols-13" data-testid="alphabet-keyboard">
            {ALPHABET.map((letter) => {
              const alreadyGuessed = gameState.guessedLetters.includes(letter);
              const isWrong = gameState.wrongLetters.includes(letter);
              const isCorrect = alreadyGuessed && !isWrong;

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={alreadyGuessed || gameState.status !== 'playing' || paused}
                  onClick={() => handleGuess(letter)}
                  aria-label={`Tebak huruf ${letter}`}
                  className={`min-h-[44px] rounded-xl border text-base font-extrabold transition-all active:scale-95 ${
                    isCorrect
                      ? 'border-[#047857] bg-[#047857] text-white shadow-xs'
                      : isWrong
                        ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C] line-through'
                        : 'border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] hover:border-[#172A46] hover:bg-[#EEF2F7]'
                  } disabled:cursor-not-allowed`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Pause Modal */}
      {paused && gameState.status !== 'completed' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D33]/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#D4DCE8]">
            <h2 className="text-2xl font-extrabold text-[#172A46]">Permainan Dijeda</h2>
            <p className="mt-1 text-sm text-[#475569]">
              Komodo sedang beristirahat sejenak. Siap melanjutkan petualangan kata?
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="w-full rounded-xl bg-[#172A46] py-3 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                Lanjutkan Bermain
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="w-full rounded-xl border border-[#CBD5E1] bg-white py-3 text-sm font-semibold text-[#172A46] hover:bg-[#EEF2F7] transition-colors"
              >
                Ulangi Dari Awal
              </button>
              <button
                type="button"
                onClick={onExit}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] py-3 text-sm font-semibold text-[#475569] hover:bg-[#EEF2F7] transition-colors"
              >
                Kembali ke Beranda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Completed Summary Modal */}
      {gameState.status === 'completed' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D33]/75 p-4 backdrop-blur-xs">
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 sm:p-8 shadow-2xl border border-[#D4DCE8]"
            data-testid="game-complete-modal"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40">
                <Award className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-2xl font-extrabold text-[#172A46]">
                  Petualangan Selesai!
                </h2>
                <p className="text-sm text-[#475569]">
                  Komodo bangga dengan usaha belajarmu hari ini.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#EEF2F7] p-3.5 text-center border border-[#D4DCE8]">
                <div className="text-xs font-medium text-[#475569]">Skor Akhir</div>
                <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
                  {verifiedSummary?.verifiedScore ?? gameState.totalScore}
                </div>
              </div>
              <div className="rounded-xl bg-[#EEF2F7] p-3.5 text-center border border-[#D4DCE8]">
                <div className="text-xs font-medium text-[#475569]">Akurasi</div>
                <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
                  {verifiedSummary?.accuracy ?? accuracyPct}%
                </div>
              </div>
              <div className="rounded-xl bg-[#EEF2F7] p-3.5 text-center border border-[#D4DCE8]">
                <div className="text-xs font-medium text-[#475569]">Benar</div>
                <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#047857]">
                  {gameState.outcomes.filter((o) => o.solved).length} / {gameState.questions.length}
                </div>
              </div>
            </div>

            {verifiedSummary && verifiedSummary.newlyUnlocked.length > 0 && (
              <div className="mt-4 rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7] p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#78350F]">
                  <Sparkles className="h-4 w-4 text-[#B45309]" />
                  Lencana Baru Terbuka!
                </div>
                <div className="mt-1 text-sm font-bold text-[#451A03]">
                  {verifiedSummary.newlyUnlocked.join(', ')}
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleRestart}
                data-start="true"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#172A46] py-3 px-4 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 rounded-xl border border-[#CBD5E1] bg-white py-3 px-4 text-sm font-semibold text-[#172A46] hover:bg-[#EEF2F7] transition-colors"
              >
                Kembali
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
