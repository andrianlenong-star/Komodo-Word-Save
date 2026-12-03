import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, Square, Users } from 'lucide-react';
import type { LiveSessionState, UserProfile } from '../../types/index';

interface LiveClassroomHostProps {
  initialState: LiveSessionState;
  hostUser: UserProfile;
  onClose: () => void;
}

export const LiveClassroomHost: React.FC<LiveClassroomHostProps> = ({
  initialState,
  hostUser,
  onClose,
}) => {
  const [session, setSession] = useState<LiveSessionState>(initialState);
  const [secondsLeft, setSecondsLeft] = useState(initialState.timeLimitSeconds);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'host:attach', pin: initialState.pin, hostId: hostUser.id }));
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        if (msg.state) {
          setSession(msg.state);
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
    };
  }, [initialState.pin, hostUser.id]);

  useEffect(() => {
    if (session.status !== 'active' || !session.questionStartedAt) {
      setSecondsLeft(session.timeLimitSeconds);
      return;
    }
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - (session.questionStartedAt ?? Date.now())) / 1000);
      setSecondsLeft(Math.max(0, session.timeLimitSeconds - elapsed));
    }, 500);
    return () => window.clearInterval(timer);
  }, [session.status, session.questionStartedAt, session.timeLimitSeconds]);

  const sendHostAction = (type: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type, pin: session.pin, hostId: hostUser.id }),
      );
    }
  };

  return (
    <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4DCE8] pb-4">
        <div>
          <div className="text-xs font-bold text-[#C2410C]">
            Sesi Kelas Langsung · {session.gameTitle}
          </div>
          <div className="mt-1 flex items-center gap-3">
            <span className="text-sm font-semibold text-[#475569]">PIN Gabung Siswa:</span>
            <span
              className="rounded-xl bg-[#172A46] px-4 py-1.5 font-mono text-2xl font-extrabold tracking-widest text-[#FCD34D] tabular-nums"
              data-testid="live-session-pin"
            >
              {session.pin}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.status === 'lobby' && (
            <button
              type="button"
              onClick={() => sendHostAction('host:start')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#172A46] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
            >
              <Play className="h-4 w-4" /> Mulai Permainan
            </button>
          )}
          {session.status === 'active' && (
            <>
              <button
                type="button"
                onClick={() => sendHostAction('host:pause')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-4 py-2.5 text-sm font-bold text-[#78350F]"
              >
                <Pause className="h-4 w-4" /> Jeda
              </button>
              <button
                type="button"
                onClick={() => sendHostAction('host:next')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#172A46] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                Soal Berikutnya <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
          {session.status === 'paused' && (
            <button
              type="button"
              onClick={() => sendHostAction('host:resume')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#172A46] px-4 py-2.5 text-sm font-bold text-white"
            >
              <Play className="h-4 w-4" /> Lanjutkan
            </button>
          )}
          {session.status !== 'ended' && (
            <button
              type="button"
              onClick={() => sendHostAction('host:end')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-2.5 text-sm font-bold text-[#B91C1C]"
            >
              <Square className="h-4 w-4" /> Akhiri Sesi
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#CBD5E1] px-4 py-2.5 text-sm font-semibold text-[#172A46] hover:bg-[#EEF2F7]"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Live Status & Current Question */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-[#D4DCE8] bg-[#EEF2F7] p-5">
          <div className="flex items-center justify-between text-xs font-bold text-[#172A46]">
            <span>
              Status:{' '}
              {session.status === 'lobby'
                ? 'Menunggu Siswa Bergabung'
                : session.status === 'active'
                  ? `Soal ${session.currentQuestionIndex + 1} dari ${session.totalQuestions}`
                  : session.status === 'paused'
                    ? 'Permainan Dijeda'
                    : 'Sesi Selesai'}
            </span>
            {session.status === 'active' && (
              <span className="font-mono text-sm font-bold text-[#C2410C] tabular-nums">
                Waktu: {secondsLeft}d
              </span>
            )}
          </div>

          {session.status === 'lobby' ? (
            <div className="py-10 text-center">
              <Users className="mx-auto h-10 w-10 text-[#172A46]" />
              <p className="mt-2 text-base font-bold text-[#172A46]">
                Bagikan PIN {session.pin} kepada siswa di kelas
              </p>
              <p className="mt-1 text-xs text-[#475569]">
                Siswa yang masuk akan langsung tampil pada daftar peserta di sebelah kanan.
              </p>
            </div>
          ) : session.currentQuestion ? (
            <div className="mt-4 space-y-3">
              <div className="text-xs font-bold text-[#C2410C]">
                {session.currentQuestion.subjectName} · {session.currentQuestion.category}
              </div>
              <p className="text-lg font-bold text-[#0F172A]">{session.currentQuestion.clue}</p>
              <div className="rounded-xl bg-white p-4 font-mono text-xl font-extrabold tracking-widest text-[#172A46] border border-[#D4DCE8]">
                {session.revealedAnswer ?? session.currentQuestion.maskedPattern}
              </div>
              {session.revealedExplanation && (
                <p className="text-xs text-[#475569]">{session.revealedExplanation}</p>
              )}
            </div>
          ) : null}
        </div>

        {/* Live Leaderboard */}
        <div className="lg:col-span-5 rounded-2xl border border-[#D4DCE8] bg-white p-5">
          <h3 className="text-base font-bold text-[#172A46]">
            Peserta & Papan Peringkat Langsung ({session.participants.length})
          </h3>
          {session.participants.length === 0 ? (
            <p className="mt-4 text-xs text-[#475569]">Belum ada siswa yang bergabung.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {session.participants.map((p, idx) => (
                <li key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="font-mono font-bold text-[#C2410C] mr-2">#{idx + 1}</span>
                    <span className="font-semibold text-[#0F172A]">{p.displayName}</span>
                    {p.finishedCurrent && session.status === 'active' && (
                      <span className="ml-2 text-xs text-[#047857]">(Selesai)</span>
                    )}
                  </div>
                  <div className="font-mono font-bold tabular-nums text-[#172A46]">
                    {p.score} poin
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
