import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Gamepad2,
  KeyRound,
  LogOut,
  Play,
  Shield,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  AchievementItem,
  GameConfig,
  LeaderboardEntry,
  UserProfile,
} from '../../types/index';
import { KomodoStage3D } from '../game/komodo3d/KomodoStage3D';

interface StudentDashboardProps {
  user: UserProfile;
  leaderboard: LeaderboardEntry[];
  onPlayGame: (gameId: string) => void;
  onJoinPin: (pin: string) => void;
  onLogout: () => void;
  onBackHome: () => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  user,
  leaderboard,
  onPlayGame,
  onJoinPin,
  onLogout,
  onBackHome,
}) => {
  const [data, setData] = useState<{
    classes: Array<{ id: string; name: string; grade_level: number; class_code: string; teacher_name: string }>;
    assignments: Array<{
      id: string;
      game_id: string;
      game_title: string;
      game_description: string;
      class_name: string;
      subject_name: string;
      due_date: string | null;
    }>;
    history: Array<{
      id: string;
      game_title: string;
      subject_name: string;
      score: number;
      accuracy: number;
      questions_correct: number;
      questions_total: number;
      completed_at: string;
    }>;
    subjectProgress: Array<{
      subject_id: string;
      subject_name: string;
      color_hex: string;
      games_played: number;
      total_points: number;
      avg_accuracy: number;
    }>;
    achievements: AchievementItem[];
    availableGames: GameConfig[];
  } | null>(null);

  const [pinInput, setPinInput] = useState('');
  const [classCodeInput, setClassCodeInput] = useState('');
  const [notice, setNotice] = useState('');

  const loadDashboard = async () => {
    try {
      const res = await api.getStudentDashboard();
      setData(res as unknown as typeof data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleJoinClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice('');
    try {
      const res = await api.joinClassByCode(classCodeInput);
      setClassCodeInput('');
      setNotice(`Berhasil bergabung ke ${res.className}!`);
      await loadDashboard();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Kode kelas tidak ditemukan.');
    }
  };

  const renderBadgeIcon = (key: string) => {
    switch (key) {
      case 'compass':
        return <Compass className="h-6 w-6" />;
      case 'book':
        return <BookOpen className="h-6 w-6" />;
      case 'zap':
        return <Zap className="h-6 w-6" />;
      case 'star':
        return <Star className="h-6 w-6" />;
      case 'trophy':
        return <Trophy className="h-6 w-6" />;
      default:
        return <Shield className="h-6 w-6" />;
    }
  };

  const totalPoints = data?.history.reduce((sum, h) => sum + h.score, 0) ?? 0;

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#0F172A]">
      <header className="border-b border-[#0F1D33] bg-[#172A46] text-white px-6 py-4 shadow-sm">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={user.avatarUrl || '/assets/aistudio/image_a67bda8c.png'}
              alt={`Foto profil ${user.fullName}`}
              className="h-12 w-12 rounded-xl object-cover border-2 border-[#F59E0B]/80 bg-[#FEF3C7]"
            />
            <div>
              <h1 className="text-lg font-extrabold text-white leading-tight">
                {user.fullName}
              </h1>
              <p className="mt-0.5 text-xs font-semibold text-[#FCD34D]">
                Kelas {user.gradeLevel ?? 5} SD · {user.schoolName || 'SD Negeri Harapan Bangsa'}
                {user.studentIdCode ? ` · ${user.studentIdCode}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackHome}
              className="rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 transition-colors"
            >
              Beranda
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FCA5A5]/40 bg-[#C2410C] px-4 py-2 text-xs font-bold text-white hover:bg-[#9A3412] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" /> Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-6 py-6 space-y-6">
        {/* Top Hero: Komodo Mascot + PIN Join + Quick Stats */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[260px]">
            <KomodoStage3D
              emotion="happy"
              environment="komodo_island"
              caption={`Ayo kumpulkan poin lagi, ${user.displayName}!`}
            />
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-[#D4DCE8] bg-white p-6 flex flex-col justify-between gap-4 shadow-xs">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-xl bg-[#172A46] p-3 sm:p-4 text-white">
                <div className="text-[11px] sm:text-xs font-semibold text-[#FCD34D] leading-tight">
                  Total Skor
                </div>
                <div className="mt-1 font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-white whitespace-nowrap">
                  {totalPoints}
                </div>
              </div>
              <div className="rounded-xl bg-[#EEF2F7] p-3 sm:p-4 border border-[#D4DCE8]">
                <div className="text-[11px] sm:text-xs font-semibold text-[#475569] leading-tight">
                  Game Selesai
                </div>
                <div className="mt-1 font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#172A46] whitespace-nowrap">
                  {data?.history.length ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#FEF3C7] p-3 sm:p-4 border border-[#F59E0B]/40">
                <div className="text-[11px] sm:text-xs font-semibold text-[#78350F] leading-tight">
                  Lencana
                </div>
                <div className="mt-1 font-mono text-xl sm:text-2xl font-extrabold tabular-nums text-[#B45309] whitespace-nowrap">
                  {data?.achievements.filter((a) => a.unlocked).length ?? 0} / 6
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pinInput.trim()) onJoinPin(pinInput.trim());
                }}
                className="flex items-center gap-2 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] p-2"
              >
                <KeyRound className="ml-2 h-4 w-4 text-[#B45309] shrink-0" />
                <input
                  type="text"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="PIN Game Kelas..."
                  className="w-full bg-transparent text-sm font-semibold text-[#0F172A] placeholder:text-[#78350F]/60 focus:outline-none tabular-nums"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#C2410C] px-3 py-2 text-xs font-bold text-white hover:bg-[#9A3412] whitespace-nowrap transition-colors"
                >
                  Gabung Game
                </button>
              </form>

              <form
                onSubmit={handleJoinClass}
                className="flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] p-2"
              >
                <input
                  type="text"
                  value={classCodeInput}
                  onChange={(e) => setClassCodeInput(e.target.value.toUpperCase())}
                  placeholder="Kode Kelas (mis. KMD5A)"
                  className="w-full bg-transparent px-2 text-sm font-semibold uppercase text-[#0F172A] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#172A46] px-3 py-2 text-xs font-bold text-white hover:bg-[#0F1D33] whitespace-nowrap transition-colors"
                >
                  Masuk Kelas
                </button>
              </form>
            </div>

            {notice && <div className="text-xs font-bold text-[#047857]">{notice}</div>}
          </div>
        </div>

        {/* Assigned Games */}
        <section className="rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
          <h2 className="text-lg font-extrabold text-[#172A46]">Tugas Game dari Guru</h2>
          {!data || data.assignments.length === 0 ? (
            <p className="mt-2 text-sm text-[#475569]">
              Belum ada tugas aktif. Gabung kelas dengan kode kelas atau mainkan game latihan di bawah.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.assignments.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col justify-between rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-4"
                >
                  <div>
                    <div className="text-xs font-bold text-[#C2410C]">
                      {a.class_name} · {a.subject_name}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#172A46]">{a.game_title}</h3>
                    <p className="mt-1 text-xs text-[#475569]">{a.game_description}</p>
                    {a.due_date && (
                      <div className="mt-2 text-xs font-semibold text-[#B45309]">
                        Batas waktu: {a.due_date}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayGame(a.game_id)}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#172A46] py-2.5 text-xs font-bold text-white hover:bg-[#0F1D33] transition-colors"
                  >
                    <Play className="h-3.5 w-3.5" /> Kerjakan Sekarang
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Available Practice Games */}
        <section className="rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
          <h2 className="text-lg font-extrabold text-[#172A46]">
            Permainan Latihan Tersedia
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {(data?.availableGames ?? []).map((g) => (
              <div
                key={g.id}
                className="flex flex-col justify-between rounded-xl border border-[#D4DCE8] bg-[#F8FAFC] p-4"
              >
                <div>
                  <div className="text-xs font-bold text-[#B45309]">
                    {g.subjectName} · Kelas {g.gradeLevel}
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-[#172A46]">{g.title}</h3>
                  <p className="mt-1 text-xs text-[#475569]">{g.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayGame(g.id)}
                  className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#172A46] bg-white py-2 text-xs font-bold text-[#172A46] hover:bg-[#172A46] hover:text-white transition-colors"
                >
                  <Gamepad2 className="h-3.5 w-3.5" /> Main Latihan
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 3D-Style Achievement Badges & Subject Progress */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7 rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
            <h2 className="text-lg font-extrabold text-[#172A46] flex items-center gap-2">
              <Award className="h-5 w-5 text-[#D97706]" /> Lencana Pencapaian Saya
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(data?.achievements ?? []).map((ach) => (
                <div
                  key={ach.id}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                    ach.unlocked
                      ? 'border-[#F59E0B]/60 bg-gradient-to-br from-[#FEF3C7] to-white shadow-xs'
                      : 'border-[#D4DCE8] bg-[#F8FAFC] opacity-65'
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-inner ${
                      ach.unlocked ? 'bg-[#D97706] text-white' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {renderBadgeIcon(ach.iconKey)}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#172A46]">{ach.name}</div>
                    <div className="text-xs text-[#475569]">{ach.description}</div>
                    <div className="mt-1 text-[11px] font-bold text-[#B45309]">
                      {ach.unlocked ? 'Sudah Diraih' : 'Belum Terbuka'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="lg:col-span-5 rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
            <h2 className="text-lg font-extrabold text-[#172A46]">Progres per Mata Pelajaran</h2>
            <div className="mt-4 space-y-3">
              {(data?.subjectProgress ?? []).slice(0, 6).map((sp) => (
                <div key={sp.subject_id}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#172A46]">{sp.subject_name}</span>
                    <span className="font-mono tabular-nums text-[#475569]">
                      {sp.total_points} poin · {sp.avg_accuracy}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#D97706]"
                      style={{ width: `${Math.min(100, Math.max(8, sp.avg_accuracy))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Game History & Leaderboard */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-[#172A46]">Riwayat Permainan Saya</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D4DCE8] text-[#475569]">
                    <th className="py-2 pr-3">Permainan</th>
                    <th className="py-2 pr-3 text-right">Benar</th>
                    <th className="py-2 pr-3 text-right">Akurasi</th>
                    <th className="py-2 text-right">Skor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.history ?? []).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#0F172A]">
                        {h.game_title}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {h.questions_correct}/{h.questions_total}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {h.accuracy}%
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold tabular-nums text-[#C2410C]">
                        {h.score}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
            <h2 className="text-base font-extrabold text-[#172A46]">Papan Peringkat Kelas</h2>
            <div className="mt-3 divide-y divide-slate-100">
              {leaderboard.slice(0, 8).map((entry) => (
                <div key={entry.userId} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#C2410C] mr-2">#{entry.rank}</span>
                    <span className="font-bold text-[#0F172A]">{entry.displayName}</span>
                    <span className="ml-2 text-[#475569]">{entry.className}</span>
                  </div>
                  <span className="font-mono font-bold tabular-nums text-[#172A46]">
                    {entry.totalPoints} poin
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
