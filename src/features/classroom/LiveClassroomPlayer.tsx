import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Heart, Trophy, Users } from 'lucide-react';
import type { KomodoEmotion, LiveSessionState, UserProfile } from '../../types/index';
import { KomodoStage3D } from '../game/komodo3d/KomodoStage3D';
import { soundEngine } from '../../services/audio';

interface LiveClassroomPlayerProps {
  pin: string;
  currentUser: UserProfile | null;
  onExit: () => void;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export const LiveClassroomPlayer: React.FC<LiveClassroomPlayerProps> = ({
  pin,
  currentUser,
  onExit,
}) => {
  const [nickname, setNickname] = useState(currentUser?.displayName ?? '');
  const [joined, setJoined] = useState(false);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [session, setSession] = useState<LiveSessionState | null>(null);
  const [error, setError] = useState('');

  // Local letter-guessing state for the synchronized question
  const [guessedLetters, setGuessedLetters] = useState<string[]>([]);
  const [wrongLetters, setWrongLetters] = useState<string[]>([]);
  const [revealedPattern, setRevealedPattern] = useState<string[]>([]);
  const [emotion, setEmotion] = useState<KomodoEmotion>('idle');
  const [questionResult, setQuestionResult] = useState<{
    solved: boolean;
    pointsAwarded: number;
    correctAnswer: string;
    explanation: string;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const lastQuestionIdxRef = useRef<number>(-1);

  const connectAndJoin = (nameToUse: string) => {
    setError('');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'player:join',
          pin,
          userId: currentUser?.id ?? null,
          displayName: nameToUse.trim(),
        }),
      );
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        if (msg.type === 'error') {
          setError(msg.message);
          return;
        }
        if (msg.type === 'player:joined') {
          setParticipantId(msg.participantId);
          setJoined(true);
        }
        if (msg.type === 'player:answer_result') {
          setQuestionResult({
            solved: msg.solved,
            pointsAwarded: msg.pointsAwarded,
            correctAnswer: msg.correctAnswer,
            explanation: msg.explanation,
          });
          setEmotion(msg.solved ? 'victory' : 'learning');
          if (msg.solved) soundEngine.playVictory();
        }
        if (msg.state) {
          const nextState = msg.state as LiveSessionState;
          setSession(nextState);
          if (nextState.currentQuestionIndex !== lastQuestionIdxRef.current) {
            lastQuestionIdxRef.current = nextState.currentQuestionIndex;
            setGuessedLetters([]);
            setWrongLetters([]);
            setQuestionResult(null);
            setEmotion('idle');
            if (nextState.currentQuestion) {
              setRevealedPattern(nextState.currentQuestion.maskedPattern.split(''));
            }
          }
        }
      } catch {
        // ignore
      }
    };
  };

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  // Because live questions mask the answer on the server until submission,
  // players type or click letters into a live answer buffer or submit the full word!
  // Let's provide a super smooth live word builder + letter buttons!
  const currentQ = session?.currentQuestion;
  const [typedWord, setTypedWord] = useState('');

  useEffect(() => {
    setTypedWord('');
  }, [session?.currentQuestionIndex]);

  const remainingAttempts = useMemo(
    () => Math.max(0, (session?.allowedAttempts ?? 4) - wrongLetters.length),
    [session?.allowedAttempts, wrongLetters.length],
  );

  const handleSubmitWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || session.status !== 'active' || !participantId || questionResult) return;
    if (!typedWord.trim()) return;

    const elapsed = session.questionStartedAt
      ? Math.floor((Date.now() - session.questionStartedAt) / 1000)
      : 0;
    const timeRemaining = Math.max(0, session.timeLimitSeconds - elapsed);

    wsRef.current?.send(
      JSON.stringify({
        type: 'player:submit_question',
        pin: session.pin,
        participantId,
        guessedWord: typedWord.trim().toUpperCase(),
        solved: true,
        wrongCount: wrongLetters.length,
        timeRemaining,
      }),
    );
  };

  const handleQuickLetterAppend = (letter: string) => {
    if (!currentQ || questionResult || session?.status !== 'active') return;
    setTypedWord((prev) => {
      const targetLen = currentQ.maskedPattern.length;
      if (prev.length >= targetLen) return prev;
      const next = prev + letter;
      if (currentQ.maskedPattern[next.length] === ' ') {
        return next + ' ';
      }
      return next;
    });
  };

  if (!joined) {
    return (
      <div className="min-h-screen bg-[#F6F4EF] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-sm">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172A46] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Kembali
          </button>
          <h1 className="mt-4 text-2xl font-extrabold text-[#172A46]">
            Gabung Kelas Langsung · PIN {pin}
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Masukkan nama panggilanmu untuk tampil di papan peringkat kelas.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nickname.trim().length >= 2) connectAndJoin(nickname);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label htmlFor="live-nickname" className="block text-xs font-semibold text-[#172A46] mb-1">
                Nama Panggilan
              </label>
              <input
                id="live-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Contoh: Raka P."
                required
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2.5 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            {error && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] px-3 py-2 text-xs text-[#B91C1C]">
                {error}
              </div>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-[#172A46] py-3 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
            >
              Masuk ke Ruang Kelas
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F4EF] p-4 sm:p-6">
      <div className="mx-auto max-w-[1200px] space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0F1D33] bg-[#172A46] text-white px-5 py-3 shadow-sm">
          <div>
            <div className="text-xs font-bold text-[#FCD34D]">
              Kelas Langsung · PIN {session?.pin ?? pin}
            </div>
            <h1 className="text-lg font-extrabold text-white">
              {session?.gameTitle ?? 'Menunggu Host'}
            </h1>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 transition-colors"
          >
            Keluar Kelas
          </button>
        </header>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4 min-h-[300px]">
            <KomodoStage3D
              emotion={emotion}
              environment={session?.environment ?? 'komodo_island'}
            />
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#D4DCE8] bg-white p-5 space-y-4 shadow-xs">
            {session?.status === 'lobby' && (
              <div className="py-12 text-center">
                <Users className="mx-auto h-10 w-10 text-[#172A46]" />
                <h2 className="mt-3 text-xl font-bold text-[#172A46]">
                  Kamu sudah masuk, {nickname}!
                </h2>
                <p className="mt-1 text-sm text-[#475569]">
                  Menunggu Bapak/Ibu Guru menekan tombol Mulai Permainan...
                </p>
              </div>
            )}

            {session?.status === 'paused' && (
              <div className="py-12 text-center">
                <h2 className="text-xl font-bold text-[#B45309]">Permainan Dijeda oleh Guru</h2>
                <p className="mt-1 text-sm text-[#475569]">Tunggu sebentar hingga dilanjutkan.</p>
              </div>
            )}

            {session?.status === 'active' && currentQ && (
              <>
                <div className="flex items-center justify-between text-xs font-bold text-[#172A46]">
                  <span>
                    Soal {session.currentQuestionIndex + 1} / {session.totalQuestions}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#C2410C]">
                    <Heart className="h-3.5 w-3.5 fill-[#C2410C]" /> {remainingAttempts} kesempatan
                  </span>
                </div>
                <div className="rounded-xl bg-[#EEF2F7] border border-[#D4DCE8] p-4">
                  <div className="text-xs font-bold text-[#C2410C]">{currentQ.category}</div>
                  <p className="mt-1 text-base font-bold text-[#0F172A]">{currentQ.clue}</p>
                </div>

                <div className="text-center font-mono text-xl font-extrabold tracking-widest text-[#172A46]">
                  Pola Kata: {revealedPattern.join(' ')}
                </div>

                {!questionResult ? (
                  <form onSubmit={handleSubmitWord} className="space-y-3">
                    <input
                      type="text"
                      value={typedWord}
                      onChange={(e) => setTypedWord(e.target.value.toUpperCase())}
                      placeholder="Ketik atau klik huruf jawaban..."
                      className="w-full rounded-xl border-2 border-[#172A46] px-4 py-3 text-center font-mono text-lg font-bold uppercase tracking-widest focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setTypedWord((w) => w.slice(0, -1))}
                        className="rounded-xl border border-[#CBD5E1] px-4 py-2.5 text-xs font-bold text-[#172A46] hover:bg-[#EEF2F7]"
                      >
                        Hapus 1 Huruf
                      </button>
                      <button
                        type="submit"
                        className="flex-1 rounded-xl bg-[#172A46] py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                      >
                        Kirim Jawaban
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5 pt-2">
                      {ALPHABET.map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => handleQuickLetterAppend(l)}
                          className="min-h-[38px] rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-bold text-[#0F172A] hover:border-[#172A46] hover:bg-[#EEF2F7]"
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </form>
                ) : (
                  <div
                    className={`rounded-xl border p-4 ${
                      questionResult.solved
                        ? 'border-[#047857]/35 bg-[#ECFDF5]'
                        : 'border-[#F59E0B]/45 bg-[#FFFBEB]'
                    }`}
                  >
                    <div className="font-bold text-[#172A46]">
                      {questionResult.solved
                        ? `Benar! +${questionResult.pointsAwarded} poin`
                        : `Jawaban benar: ${questionResult.correctAnswer}`}
                    </div>
                    <p className="mt-1 text-xs text-[#334155]">{questionResult.explanation}</p>
                    <p className="mt-2 text-xs font-semibold text-[#172A46]">
                      Menunggu guru berpindah ke soal berikutnya...
                    </p>
                  </div>
                )}
              </>
            )}

            {session?.status === 'ended' && (
              <div className="py-8 text-center">
                <Trophy className="mx-auto h-10 w-10 text-[#D97706]" />
                <h2 className="mt-3 text-xl font-extrabold text-[#172A46]">
                  Sesi Kelas Selesai!
                </h2>
                <p className="mt-1 text-sm text-[#475569]">
                  Lihat peringkat akhir pada papan peringkat di samping.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-3 rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs">
            <h3 className="text-sm font-extrabold text-[#172A46]">Papan Peringkat Kelas</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {(session?.participants ?? []).map((p, idx) => (
                <li key={p.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-semibold text-[#0F172A]">
                    #{idx + 1} {p.displayName}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#C2410C]">
                    {p.score}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
