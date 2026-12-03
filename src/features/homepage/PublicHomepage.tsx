import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Gamepad2,
  GraduationCap,
  KeyRound,
  Layers,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type {
  GameConfig,
  GameMode,
  KomodoEmotion,
  LeaderboardEntry,
  SubjectItem,
  UserProfile,
} from '../../types/index';
import { KomodoStage3D } from '../game/komodo3d/KomodoStage3D';

interface PublicHomepageProps {
  subjects: SubjectItem[];
  games: GameConfig[];
  leaderboard: LeaderboardEntry[];
  stats: { totalQuestions: number; totalGames: number; totalStudents: number };
  currentUser: UserProfile | null;
  onStartQuickPlay: (mode?: GameMode, subjectId?: string) => void;
  onPlayGameById: (gameId: string) => void;
  onJoinPin: (pin: string) => void;
  onOpenAuth: (roleTab: 'teacher' | 'student' | 'super_admin') => void;
  onGoDashboard: () => void;
}

const DEMO_WORD = 'KOMODO';
const DEMO_LETTERS = ['K', 'O', 'M', 'D', 'A', 'Z'];

const GAME_MODES_SHOWCASE: Array<{ mode: GameMode; name: string; desc: string }> = [
  { mode: 'classic', name: 'Classic Word Rescue', desc: 'Tebak kata tunggal berdasarkan petunjuk kurikulum.' },
  { mode: 'phrase', name: 'Phrase Rescue', desc: 'Tebak idiom, peribahasa, dan semboyan nasional.' },
  { mode: 'picture', name: 'Picture Word Rescue', desc: 'Identifikasi kosakata melalui ilustrasi visual.' },
  { mode: 'definition', name: 'Definition Challenge', desc: 'Temukan istilah yang tepat dari definisi ilmiah.' },
  { mode: 'synonym', name: 'Synonym Challenge', desc: 'Tebak persamaan kata Bahasa Indonesia.' },
  { mode: 'antonym', name: 'Antonym Challenge', desc: 'Tebak lawan kata yang sesuai konteks.' },
  { mode: 'sentence', name: 'Sentence Completion', desc: 'Lengkapi kata yang hilang dalam kalimat efektif.' },
  { mode: 'english_vocab', name: 'English Vocabulary', desc: 'Belajar kosakata bahasa Inggris dengan petunjuk Indonesia.' },
  { mode: 'team_battle', name: 'Team Battle', desc: 'Kompetisi dua tim siswa di papan tulis kelas.' },
  { mode: 'daily_challenge', name: 'Daily Word Challenge', desc: 'Tantangan kata harian untuk mengasah wawasan.' },
];

export const PublicHomepage: React.FC<PublicHomepageProps> = ({
  subjects,
  games,
  leaderboard,
  stats,
  currentUser,
  onStartQuickPlay,
  onPlayGameById,
  onJoinPin,
  onOpenAuth,
  onGoDashboard,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [demoGuessed, setDemoGuessed] = useState<string[]>(['K', 'O']);
  const [demoEmotion, setDemoEmotion] = useState<KomodoEmotion>('idle');
  const [infoModal, setInfoModal] = useState<'about' | 'contact' | 'privacy' | 'terms' | null>(null);

  const handleDemoLetter = (letter: string) => {
    if (demoGuessed.includes(letter)) return;
    const next = [...demoGuessed, letter];
    setDemoGuessed(next);
    if (DEMO_WORD.includes(letter)) {
      const done = DEMO_WORD.split('').every((ch) => next.includes(ch));
      setDemoEmotion(done ? 'victory' : 'happy');
    } else {
      setDemoEmotion('encouraging');
    }
  };

  const resetDemo = () => {
    setDemoGuessed(['K', 'O']);
    setDemoEmotion('idle');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim().length >= 4) {
      onJoinPin(pinInput.trim());
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#0F172A]">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="border-b border-[#0F1D33] bg-[#172A46] text-white shadow-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            EduZone <span className="text-[#FCD34D]">Komodo</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-200">
            <a href="#cara-bermain" className="hover:text-[#FCD34D] transition-colors whitespace-nowrap shrink-0">
              Cara Bermain
            </a>
            <a href="#mata-pelajaran" className="hover:text-[#FCD34D] transition-colors whitespace-nowrap shrink-0">
              Mata Pelajaran
            </a>
            <a href="#fitur" className="hover:text-[#FCD34D] transition-colors whitespace-nowrap shrink-0">
              Fitur
            </a>
            <a href="#papan-skor" className="hover:text-[#FCD34D] transition-colors whitespace-nowrap shrink-0">
              Papan Skor
            </a>
          </nav>

          <div className="shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={onGoDashboard}
                className="rounded-xl bg-[#D97706] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#B45309] whitespace-nowrap shrink-0 transition-colors"
              >
                Dasbor ({currentUser.displayName})
              </button>
            ) : (
              <button
                type="button"
                data-start="true"
                onClick={() => onStartQuickPlay('classic')}
                className="rounded-xl bg-[#D97706] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#B45309] whitespace-nowrap shrink-0 transition-colors"
              >
                Mulai Bermain
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 1. HERO SECTION */}
      <section id="top" className="mx-auto max-w-[1280px] px-6 py-10 lg:py-14">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-bold uppercase tracking-wide text-[#C2410C]">
              Platform Game Edukasi SD Kelas 1–6 · Kurikulum Indonesia
            </p>
            <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold leading-[1.12] tracking-tight text-[#172A46] text-balance">
              EduZone Komodo Word Rescue
            </h1>
            <p className="mt-4 text-lg font-bold leading-relaxed text-[#B45309] max-w-xl">
              “Belajar Kata, Taklukkan Tantangan, Jelajahi Pengetahuan!”
            </p>
            <p className="mt-3 text-base leading-relaxed text-[#475569] max-w-xl">
              Bantu sahabat Komodo menebak kata, frasa, definisi, dan kosakata bahasa Inggris
              dengan cara menyenangkan, aman untuk anak, dan terintegrasi ruang kelas langsung.
            </p>

            {/* Primary & Role Login CTAs */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => onStartQuickPlay('classic')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#172A46] px-6 py-3.5 text-base font-bold text-white shadow-sm hover:bg-[#0F1D33] transition-colors"
              >
                <Gamepad2 className="h-5 w-5 text-[#FCD34D]" />
                Mulai Bermain
              </button>
              <button
                type="button"
                onClick={() => (currentUser ? onGoDashboard() : onOpenAuth('teacher'))}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-5 py-3.5 text-sm font-bold text-[#172A46] hover:bg-[#EEF2F7] transition-colors"
              >
                <GraduationCap className="h-4 w-4 text-[#172A46]" />
                Login Guru
              </button>
              <button
                type="button"
                onClick={() => (currentUser ? onGoDashboard() : onOpenAuth('student'))}
                className="inline-flex items-center gap-2 rounded-xl border border-[#F59E0B] bg-[#FEF3C7] px-5 py-3.5 text-sm font-bold text-[#78350F] hover:bg-[#FDE68A] transition-colors"
              >
                <Compass className="h-4 w-4 text-[#B45309]" />
                Login Siswa
              </button>
            </div>

            {/* Join Live Classroom by Game PIN */}
            <form
              onSubmit={handlePinSubmit}
              className="mt-6 flex max-w-md items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white p-1.5 shadow-sm"
            >
              <KeyRound className="ml-2.5 h-4 w-4 text-[#C2410C] shrink-0" />
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan PIN Kelas Langsung (6 digit)"
                aria-label="Masukkan PIN Kelas Langsung"
                className="w-full bg-transparent px-2 py-2 text-sm font-semibold text-[#0F172A] placeholder:text-slate-400 focus:outline-none tabular-nums"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-bold text-white hover:bg-[#9A3412] whitespace-nowrap shrink-0 transition-colors"
              >
                Gabung PIN
              </button>
            </form>
          </div>

          {/* 3D Animated Komodo Hero Showcase over Uploaded Cove Backdrop */}
          <div className="lg:col-span-6 min-h-[360px] lg:min-h-[450px]">
            <KomodoStage3D
              emotion={demoEmotion}
              environment="komodo_island"
              caption="Komodo Siap Menemanimu Belajar!"
            />
          </div>
        </div>

        {/* Full-Width Quantitative Summary Strip below Hero */}
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4 border-t border-b border-[#D4DCE8] py-6">
          <div>
            <div className="font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
              {stats.totalQuestions}+ Soal
            </div>
            <div className="text-xs font-medium text-[#475569]">Tervalidasi Kurikulum SD 1–6</div>
          </div>
          <div>
            <div className="font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
              10 Mode
            </div>
            <div className="text-xs font-medium text-[#475569]">Variasi Permainan Kata & Gambar</div>
          </div>
          <div>
            <div className="font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
              6 Dunia 3D
            </div>
            <div className="text-xs font-medium text-[#475569]">Pulau Komodo hingga Antariksa</div>
          </div>
          <div>
            <div className="font-mono text-2xl font-extrabold tabular-nums text-[#C2410C]">
              {stats.totalGames} Paket
            </div>
            <div className="text-xs font-medium text-[#475569]">Game Edukasi Siap Dimainkan</div>
          </div>
        </div>
      </section>

      {/* 2. HOW TO PLAY + INTERACTIVE MINI DEMO */}
      <section id="cara-bermain" className="bg-white border-y border-[#D4DCE8] py-14">
        <div className="mx-auto max-w-[1280px] px-6 grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h2 className="text-3xl font-extrabold text-[#172A46] text-balance">
              Cara Bermain Komodo Word Rescue
            </h2>
            <p className="text-base text-[#475569] leading-relaxed">
              Setiap tantangan menyajikan petunjuk edukatif dan kotak huruf tersembunyi.
              Tidak ada animasi kekerasan—Komodo selalu menyemangati siswa agar belajar dari setiap tebakan.
            </p>
            <ol className="space-y-3 text-sm text-[#0F172A]">
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#172A46] font-mono text-xs font-bold text-[#FCD34D]">
                  1
                </span>
                <span>Baca petunjuk soal, kategori materi, atau amati petunjuk gambar yang muncul.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#172A46] font-mono text-xs font-bold text-[#FCD34D]">
                  2
                </span>
                <span>Pilih huruf A–Z di layar atau ketik di keyboard. Huruf benar otomatis membuka semua posisinya.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#172A46] font-mono text-xs font-bold text-[#FCD34D]">
                  3
                </span>
                <span>Tersedia 4 kesempatan salah, bantuan huruf, dan penjelasan edukatif di setiap akhir kata.</span>
              </li>
            </ol>
          </div>

          {/* Interactive Mini Demo */}
          <div className="lg:col-span-6 rounded-2xl border border-[#D4DCE8] bg-[#EEF2F7] p-6">
            <div className="flex items-center justify-between text-xs font-bold text-[#172A46]">
              <span>Demo Interaktif · Coba Klik Huruf di Bawah</span>
              <button
                type="button"
                onClick={resetDemo}
                className="text-[#C2410C] underline hover:text-[#9A3412]"
              >
                Atur Ulang Demo
              </button>
            </div>
            <p className="mt-3 text-sm font-semibold text-[#0F172A]">
              Petunjuk: Kadal raksasa asli Nusa Tenggara Timur yang menjadi maskot EduZone.
            </p>
            <div className="my-5 flex flex-wrap justify-center gap-2">
              {DEMO_WORD.split('').map((ch, idx) => {
                const open = demoGuessed.includes(ch);
                return (
                  <div
                    key={idx}
                    className={`flex h-12 w-10 items-center justify-center rounded-xl border-2 text-xl font-extrabold ${
                      open
                        ? 'animate-letter-pop border-[#047857] bg-[#ECFDF5] text-[#064E3B]'
                        : 'border-[#CBD5E1] bg-white text-transparent'
                    }`}
                  >
                    {open ? ch : '_'}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {DEMO_LETTERS.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => handleDemoLetter(l)}
                  disabled={demoGuessed.includes(l)}
                  className={`min-h-[40px] min-w-[44px] rounded-lg border px-3 text-sm font-bold transition-colors ${
                    demoGuessed.includes(l)
                      ? DEMO_WORD.includes(l)
                        ? 'border-[#047857] bg-[#047857] text-white'
                        : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C] line-through'
                      : 'border-[#CBD5E1] bg-white text-[#172A46] hover:bg-[#172A46] hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. LEARNING CATEGORIES & FEATURED GAMES */}
      <section id="mata-pelajaran" className="mx-auto max-w-[1280px] px-6 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-extrabold text-[#172A46]">
              Kategori Pembelajaran SD Kelas 1–6
            </h2>
            <p className="mt-1.5 text-sm text-[#475569]">
              Pilih mata pelajaran untuk langsung memainkan tantangan kata sesuai jenjang kelas.
            </p>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.slice(0, 6).map((subj) => (
            <div
              key={subj.id}
              className="flex flex-col justify-between rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-[#C2410C]">
                  <span>{subj.code}</span>
                  <span className="text-[#475569]">Kelas 1–6 SD</span>
                </div>
                <h3 className="mt-2 text-lg font-bold text-[#172A46]">{subj.name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">{subj.description}</p>
              </div>
              <button
                type="button"
                onClick={() => onStartQuickPlay('classic', subj.id)}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#172A46] hover:text-[#C2410C] transition-colors"
              >
                Mainkan {subj.name}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Playable Featured Game Packages */}
        <div className="mt-12">
          <h3 className="text-2xl font-extrabold text-[#172A46]">
            Paket Petualangan Siap Dimainkan
          </h3>
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {games.map((g) => (
              <div
                key={g.id}
                className="flex flex-col justify-between rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="text-xs font-bold text-[#B45309]">
                    {g.subjectName} · Kelas {g.gradeLevel} · {g.difficulty}
                  </div>
                  <h4 className="mt-1.5 text-lg font-bold text-[#172A46]">{g.title}</h4>
                  <p className="mt-1.5 text-sm text-[#475569]">{g.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayGameById(g.id)}
                  className="mt-4 w-full rounded-xl bg-[#172A46] py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                >
                  Mainkan Sekarang
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. GAME FEATURES & 10 MODES */}
      <section id="fitur" className="bg-white border-y border-[#D4DCE8] py-14">
        <div className="mx-auto max-w-[1280px] px-6">
          <h2 className="text-3xl font-extrabold text-[#172A46]">
            Fitur Lengkap untuk Guru & Siswa
          </h2>
          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { icon: Gamepad2, title: 'Tebak Kata Interaktif', desc: '10 mode permainan kata, frasa, gambar, sinonim, dan antonim.' },
              { icon: BookOpen, title: 'Soal Kustom Guru', desc: 'Buat soal manual atau impor massal lewat CSV dengan templat.' },
              { icon: Users, title: 'Kompetisi Kelas Live', desc: 'Guru pimpin permainan serentak dengan PIN kelas real-time.' },
              { icon: Trophy, title: 'Pelacakan Progres', desc: 'Rekap akurasi huruf, lencana pencapaian, dan ekspor laporan.' },
              { icon: Sparkles, title: 'Generator Soal AI', desc: 'Asisten AI Kurikulum Merdeka untuk membuat draf soal instan.' },
            ].map((feat, idx) => (
              <div key={idx} className="rounded-2xl border border-[#D4DCE8] bg-[#EEF2F7] p-5">
                <feat.icon className="h-6 w-6 text-[#C2410C]" />
                <h3 className="mt-3 text-base font-bold text-[#172A46]">{feat.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">{feat.desc}</p>
              </div>
            ))}
          </div>

          <h3 className="mt-12 text-xl font-extrabold text-[#172A46]">
            Coba 10 Mode Permainan Komodo Word Rescue
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {GAME_MODES_SHOWCASE.map((item) => (
              <button
                key={item.mode}
                type="button"
                onClick={() => onStartQuickPlay(item.mode)}
                className="text-left rounded-xl border border-[#D4DCE8] bg-[#F8FAFC] p-4 hover:border-[#172A46] hover:bg-[#EEF2F7] transition-colors"
              >
                <div className="flex items-center justify-between">
                  <Layers className="h-4 w-4 text-[#172A46]" />
                  <ArrowRight className="h-3.5 w-3.5 text-[#C2410C]" />
                </div>
                <div className="mt-2 text-sm font-bold text-[#172A46]">{item.name}</div>
                <div className="mt-1 text-xs text-[#475569]">{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 5. LEADERBOARD PREVIEW */}
      <section id="papan-skor" className="mx-auto max-w-[1280px] px-6 py-14">
        <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold text-[#172A46]">
                Papan Skor Petualang Kata
              </h2>
              <p className="mt-1 text-xs text-[#475569]">
                Menampilkan nama panggilan untuk menjaga privasi data siswa sekolah dasar.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('student')}
              className="rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] px-4 py-2 text-xs font-bold text-[#172A46] hover:bg-[#E2E8F0] transition-colors"
            >
              Masuk untuk Simpan Skor
            </button>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#D4DCE8] text-xs font-semibold text-[#475569]">
                  <th className="py-2.5 pr-4">Peringkat</th>
                  <th className="py-2.5 pr-4">Nama Panggilan</th>
                  <th className="py-2.5 pr-4">Kelas</th>
                  <th className="py-2.5 pr-4 text-right">Akurasi</th>
                  <th className="py-2.5 text-right">Total Poin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaderboard.slice(0, 8).map((entry) => (
                  <tr key={entry.userId}>
                    <td className="py-3 pr-4 font-mono font-bold tabular-nums text-[#C2410C]">
                      #{entry.rank}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-[#0F172A]">
                      {entry.displayName}
                    </td>
                    <td className="py-3 pr-4 text-[#475569]">{entry.className}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#475569]">
                      {entry.accuracy}%
                    </td>
                    <td className="py-3 text-right font-mono font-bold tabular-nums text-[#172A46]">
                      {entry.totalPoints}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. FOOTER */}
      <footer className="border-t border-[#0F1D33] bg-[#172A46] py-8 text-slate-200">
        <div className="mx-auto flex max-w-[1280px] flex-col sm:flex-row items-center justify-between gap-4 px-6 text-xs">
          <div className="font-semibold text-white">
            © 2026 EduZone Komodo Word Rescue · Platform Belajar SD Kelas 1–6
          </div>
          <div className="flex flex-wrap items-center gap-5 font-medium">
            <button type="button" onClick={() => setInfoModal('about')} className="hover:text-[#FCD34D]">
              Tentang EduZone
            </button>
            <button type="button" onClick={() => setInfoModal('contact')} className="hover:text-[#FCD34D]">
              Kontak
            </button>
            <button type="button" onClick={() => setInfoModal('privacy')} className="hover:text-[#FCD34D]">
              Kebijakan Privasi
            </button>
            <button type="button" onClick={() => setInfoModal('terms')} className="hover:text-[#FCD34D]">
              Syarat & Ketentuan
            </button>
          </div>
        </div>
      </footer>

      {infoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D33]/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#D4DCE8]">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172A46]">
                {infoModal === 'about' && 'Tentang EduZone Komodo Word Rescue'}
                {infoModal === 'contact' && 'Kontak EduZone Indonesia'}
                {infoModal === 'privacy' && 'Kebijakan Privasi Siswa'}
                {infoModal === 'terms' && 'Syarat & Ketentuan Penggunaan'}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                aria-label="Tutup informasi"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              {infoModal === 'about' &&
                'EduZone Komodo Word Rescue adalah platform gim edukasi tebak kata berbahasa Indonesia untuk siswa SD kelas 1–6 yang memadukan mekanisme tebak huruf klasik dengan maskot 3D Komodo ramah anak dan Studio Soal AI.'}
              {infoModal === 'contact' &&
                'Hubungi tim dukungan sekolah EduZone melalui surel halo@eduzone.id atau koordinator kurikulum di sekolah dasar mitra Anda.'}
              {infoModal === 'privacy' &&
                'EduZone menjaga keamanan data anak sekolah dasar. Papan skor publik hanya menampilkan nama panggilan siswa tanpa mengekspos alamat email atau identitas pribadi.'}
              {infoModal === 'terms' &&
                'Seluruh konten soal ditujukan untuk kegiatan belajar mengajar di sekolah dan di rumah. Guru bertanggung jawab meninjau draf soal hasil AI sebelum diterbitkan ke siswa.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
