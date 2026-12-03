import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Copy,
  Download,
  Edit3,
  Gamepad2,
  GraduationCap,
  LogOut,
  Play,
  Plus,
  Printer,
  Radio,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  AdventureEnvironment,
  ClassroomItem,
  DifficultyLevel,
  GameConfig,
  GameMode,
  LiveSessionState,
  QuestionItem,
  StudentProgressSummary,
  SubjectItem,
  UserProfile,
} from '../../types/index';
import { generateStudentImportTemplateCsv, splitCsvLine, toCsvString } from '../../utils/csvUtils';
import { LiveClassroomHost } from '../classroom/LiveClassroomHost';
import { QuestionStudio } from '../question-studio/QuestionStudio';

interface TeacherDashboardProps {
  user: UserProfile;
  subjects: SubjectItem[];
  onPreviewGame: (gameId: string) => void;
  onLogout: () => void;
  onBackHome: () => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  subjects,
  onPreviewGame,
  onLogout,
  onBackHome,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'classes' | 'students' | 'games' | 'studio' | 'live' | 'reports'
  >('overview');

  const [classes, setClasses] = useState<ClassroomItem[]>([]);
  const [students, setStudents] = useState<Array<StudentProgressSummary & { classId: string | null }>>([]);
  const [games, setGames] = useState<GameConfig[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [assignments, setAssignments] = useState<
    Array<{
      id: string;
      game_id: string;
      game_title: string;
      class_id: string;
      class_name: string;
      due_date: string | null;
      status: string;
    }>
  >([]);
  const [reports, setReports] = useState<{
    overview: {
      totalStudents: number;
      totalClasses: number;
      totalGames: number;
      totalQuestions: number;
      activeSessions: number;
      averageScore: number;
      averageAccuracy: number;
    };
    classPerformance: Array<{
      id: string;
      name: string;
      grade_level: number;
      student_count: number;
      avg_score: number;
      avg_accuracy: number;
    }>;
    questionAccuracy: Array<{
      id: string;
      title: string;
      hidden_answer: string;
      subject_name: string;
      attempts: number;
      solved_count: number;
      accuracy_pct: number;
    }>;
    missedLetters: Array<{ letter: string; count: number }>;
  } | null>(null);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Class Creation / Deletion
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState(5);
  const [newClassDesc, setNewClassDesc] = useState('');
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<ClassroomItem | null>(null);

  // Add Student Modal/Form
  const [selectedClassId, setSelectedClassId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentSchool, setStudentSchool] = useState('SD Negeri Harapan Bangsa');
  const [studentNis, setStudentNis] = useState('');

  // Game Creator Form
  const [showGameForm, setShowGameForm] = useState(false);
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [gameTitle, setGameTitle] = useState('');
  const [gameDesc, setGameDesc] = useState('');
  const [gameSubjectId, setGameSubjectId] = useState(subjects[0]?.id ?? 'sub-bindo');
  const [gameGrade, setGameGrade] = useState(5);
  const [gameMode, setGameMode] = useState<GameMode>('classic');
  const [gameEnv, setGameEnv] = useState<AdventureEnvironment>('komodo_island');
  const [gameDiff, setGameDiff] = useState<DifficultyLevel>('sedang');
  const [gameAttempts, setGameAttempts] = useState(4);
  const [gameTimer, setGameTimer] = useState(60);
  const [gameStatus, setGameStatus] = useState<'published' | 'draft'>('published');
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);

  // Assign Game to Class
  const [assignGameId, setAssignGameId] = useState('');
  const [assignClassId, setAssignClassId] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('2026-12-30');

  // Live Session Host
  const [liveSession, setLiveSession] = useState<LiveSessionState | null>(null);

  const loadAll = async () => {
    try {
      const [clsRes, stuRes, gameRes, qRes, asgRes, repRes] = await Promise.all([
        api.getClasses(),
        api.getTeacherStudents(),
        api.getTeacherGames(),
        api.getQuestions(),
        api.getAssignments(),
        api.getTeacherReports(),
      ]);
      setClasses(clsRes.classes);
      if (clsRes.classes.length > 0 && !selectedClassId) {
        setSelectedClassId(clsRes.classes[0].id);
        setAssignClassId(clsRes.classes[0].id);
      }
      setStudents(stuRes.students);
      setGames(gameRes.games);
      if (gameRes.games.length > 0 && !assignGameId) {
        setAssignGameId(gameRes.games[0].id);
      }
      setQuestions(qRes.questions);
      setAssignments(asgRes.assignments);
      setReports(repRes);
    } catch (err) {
      setNotice({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal memuat data dasbor guru.',
      });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await api.createClass({
        name: newClassName,
        gradeLevel: newClassGrade,
        description: newClassDesc,
      });
      setNewClassName('');
      setNewClassDesc('');
      setSelectedClassId(res.classroom.id);
      setNotice({
        type: 'ok',
        msg: `Kelas "${res.classroom.name}" dibuat dengan kode ${res.classroom.classCode}.`,
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal membuat kelas.' });
    }
  };

  const handleDeleteClass = async () => {
    if (!confirmDeleteClass) return;
    try {
      await api.deleteClass(confirmDeleteClass.id);
      setConfirmDeleteClass(null);
      setNotice({ type: 'ok', msg: 'Kelas berhasil dihapus.' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menghapus kelas.' });
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) {
      setNotice({ type: 'err', msg: 'Pilih atau buat kelas terlebih dahulu.' });
      return;
    }
    try {
      await api.addStudentToClass(selectedClassId, {
        fullName: studentName,
        schoolName: studentSchool,
        studentIdCode: studentNis,
      });
      setStudentName('');
      setStudentNis('');
      setNotice({ type: 'ok', msg: 'Siswa berhasil ditambahkan ke kelas (dapat langsung masuk tanpa email/sandi).' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menambah siswa.' });
    }
  };

  const handleCsvStudentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClassId) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const lines = String(reader.result ?? '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const rows: Array<{
        fullName: string;
        displayName?: string;
        email?: string;
        schoolName?: string;
        studentIdCode?: string;
      }> = [];
      lines.forEach((line, idx) => {
        const cols = splitCsvLine(line);
        if (idx === 0 && cols[0]?.toLowerCase().includes('nama')) return;
        if (cols[0]) {
          const col2 = cols[2]?.trim() ?? '';
          const isEmail = col2.includes('@');
          rows.push({
            fullName: cols[0],
            displayName: cols[1] || cols[0].split(' ')[0],
            email: isEmail ? col2 : undefined,
            schoolName: !isEmail && col2 ? col2 : 'SD Negeri Harapan Bangsa',
            studentIdCode: cols[3],
          });
        }
      });
      if (rows.length > 0) {
        const res = await api.bulkImportStudents(selectedClassId, rows);
        setNotice({ type: 'ok', msg: `${res.added} siswa berhasil diimpor ke kelas.` });
        await loadAll();
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadStudentTemplate = () => {
    const csv = generateStudentImportTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-siswa-eduzone.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      const payload = {
        title: gameTitle,
        description: gameDesc,
        subjectId: gameSubjectId,
        gradeLevel: gameGrade,
        gameMode,
        environment: gameEnv,
        difficulty: gameDiff,
        allowedAttempts: gameAttempts,
        timeLimitSeconds: gameTimer,
        status: gameStatus,
        questionIds: selectedQuestionIds,
        maxQuestions: selectedQuestionIds.length || 6,
      };
      if (editingGameId) {
        await api.updateGame(editingGameId, payload);
        setNotice({ type: 'ok', msg: 'Pengaturan permainan diperbarui.' });
      } else {
        await api.createGame(payload);
        setNotice({ type: 'ok', msg: 'Permainan baru berhasil dibuat!' });
      }
      setShowGameForm(false);
      setEditingGameId(null);
      setGameTitle('');
      setGameDesc('');
      setSelectedQuestionIds([]);
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menyimpan game.' });
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createAssignment({
        gameId: assignGameId,
        classId: assignClassId,
        dueDate: assignDueDate,
        maxAttempts: 3,
      });
      setNotice({ type: 'ok', msg: 'Tugas permainan berhasil dikirim ke kelas.' });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menugaskan game.' });
    }
  };

  const handleStartLive = async (gameId: string) => {
    try {
      const res = await api.createLiveSession(gameId);
      setLiveSession(res.state);
      setActiveTab('live');
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal memulai kelas live.' });
    }
  };

  const handleExportReportCsv = () => {
    const csv = toCsvString(
      ['Nama Siswa', 'NIS', 'Kelas', 'Game Dimainkan', 'Total Poin', 'Akurasi (%)'],
      students.map((s) => [
        s.fullName,
        s.studentIdCode,
        s.className,
        s.gamesPlayed,
        s.totalPoints,
        s.averageAccuracy,
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'laporan-nilai-siswa-eduzone.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#0F172A]">
      {/* Teacher Header */}
      <header className="no-print border-b border-[#0F1D33] bg-[#172A46] text-white px-6 py-4 shadow-sm">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/image_a67bda8c.png"
              alt="EduZone Komodo"
              className="h-10 w-10 rounded-xl object-cover border border-[#F59E0B]/60"
            />
            <div>
              <h1 className="text-lg font-extrabold text-white">Dasbor Guru EduZone</h1>
              <p className="text-xs font-medium text-[#FCD34D]">{user.fullName}</p>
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

      <div className="mx-auto max-w-[1360px] px-6 py-6 space-y-6">
        {/* Navigation Tabs */}
        <nav className="no-print flex flex-wrap gap-1.5 rounded-2xl bg-white p-1.5 border border-[#D4DCE8] shadow-xs">
          {[
            { id: 'overview', label: 'Ringkasan', icon: GraduationCap },
            { id: 'classes', label: 'Kelola Kelas', icon: Users },
            { id: 'students', label: 'Data Siswa', icon: Users },
            { id: 'games', label: 'Kelola Game', icon: Gamepad2 },
            { id: 'studio', label: 'Studio Soal & AI', icon: BookOpen },
            { id: 'live', label: 'Kelas Langsung (PIN)', icon: Radio },
            { id: 'reports', label: 'Laporan & Analitik', icon: BarChart3 },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id as typeof activeTab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === item.id
                  ? 'bg-[#172A46] text-white shadow-xs'
                  : 'text-[#172A46] hover:bg-[#EEF2F7]'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
        </nav>

        {notice && (
          <div
            className={`no-print rounded-xl border px-4 py-3 text-sm font-medium ${
              notice.type === 'ok'
                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            {notice.msg}
          </div>
        )}

        {/* OVERVIEW */}
        {activeTab === 'overview' && reports && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Total Siswa', value: reports.overview.totalStudents },
                { label: 'Total Kelas', value: reports.overview.totalClasses },
                { label: 'Total Game', value: reports.overview.totalGames },
                { label: 'Total Soal', value: reports.overview.totalQuestions },
                { label: 'Rata-rata Skor', value: reports.overview.averageScore },
                { label: 'Rata-rata Akurasi', value: `${reports.overview.averageAccuracy}%` },
              ].map((stat, i) => (
                <div key={i} className="rounded-2xl border border-[#D4DCE8] bg-white p-4 shadow-xs">
                  <div className="text-xs font-semibold text-[#475569]">{stat.label}</div>
                  <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#172A46]">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs">
                <h2 className="text-base font-bold text-[#172A46]">Aksi Cepat Guru</h2>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('studio')}
                    className="rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] p-4 text-left hover:border-[#172A46] hover:bg-[#E2E8F0] transition-colors"
                  >
                    <div className="text-sm font-bold text-[#172A46]">Buat Soal AI / Manual</div>
                    <div className="mt-1 text-xs text-[#475569]">Tambah soal ke bank soal kurikulum</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (games[0]) handleStartLive(games[0].id);
                      else setActiveTab('live');
                    }}
                    className="rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7] p-4 text-left hover:bg-[#FDE68A] transition-colors"
                  >
                    <div className="text-sm font-bold text-[#92400E]">Mulai Sesi Kelas PIN</div>
                    <div className="mt-1 text-xs text-[#78350F]">Mainkan bersama di layar kelas</div>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs">
                <h2 className="text-base font-bold text-[#172A46]">Ringkasan Performa Kelas</h2>
                <div className="mt-3 space-y-2.5">
                  {reports.classPerformance.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] px-4 py-2.5 text-sm"
                    >
                      <div>
                        <span className="font-bold text-[#172A46]">{cp.name}</span>
                        <span className="ml-2 text-xs text-[#475569]">({cp.student_count} siswa)</span>
                      </div>
                      <div className="font-mono text-xs font-bold tabular-nums text-[#C2410C]">
                        Rata-rata: {cp.avg_score} poin · {cp.avg_accuracy}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CLASS MANAGEMENT */}
        {activeTab === 'classes' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-5">
              <form
                onSubmit={handleCreateClass}
                className="rounded-2xl border border-[#D4DCE8] bg-white p-5 space-y-3 shadow-xs"
              >
                <h2 className="text-base font-bold text-[#172A46]">Buat Kelas Baru</h2>
                <div>
                  <label className="block text-xs font-semibold text-[#172A46] mb-1">
                    Nama Kelas *
                  </label>
                  <input
                    type="text"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="Contoh: Kelas 5B Garuda"
                    required
                    className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172A46] mb-1">
                    Tingkat Kelas (1–6)
                  </label>
                  <select
                    value={newClassGrade}
                    onChange={(e) => setNewClassGrade(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6].map((g) => (
                      <option key={g} value={g}>
                        Kelas {g} SD
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172A46] mb-1">
                    Keterangan
                  </label>
                  <input
                    type="text"
                    value={newClassDesc}
                    onChange={(e) => setNewClassDesc(e.target.value)}
                    placeholder="Tahun ajaran 2026/2027"
                    className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[#172A46] py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                >
                  Buat Kelas & Kode
                </button>
              </form>

              <form
                onSubmit={handleAddStudent}
                className="rounded-2xl border border-[#D4DCE8] bg-white p-5 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#172A46]">Tambah Siswa ke Kelas</h2>
                  <button
                    type="button"
                    onClick={handleDownloadStudentTemplate}
                    className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] underline"
                  >
                    Unduh Templat CSV
                  </button>
                </div>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (Kode: {c.classCode})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Nama Lengkap Siswa *"
                  required
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                />
                <input
                  type="text"
                  value={studentSchool}
                  onChange={(e) => setStudentSchool(e.target.value)}
                  placeholder="Asal Sekolah Siswa *"
                  required
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                />
                <input
                  type="text"
                  value={studentNis}
                  onChange={(e) => setStudentNis(e.target.value)}
                  placeholder="Nomor Induk Siswa (NIS) — Opsional"
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-[#172A46] py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                  >
                    Tambah Siswa
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] px-3.5 py-2.5 text-xs font-bold text-[#172A46] hover:bg-[#E2E8F0] transition-colors">
                    <Upload className="h-3.5 w-3.5" /> Impor CSV
                    <input type="file" accept=".csv,.txt" onChange={handleCsvStudentUpload} className="hidden" />
                  </label>
                </div>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {classes.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#C2410C]">
                      Kelas {c.gradeLevel} SD · Kode Gabung:{' '}
                      <span className="font-mono font-bold text-[#172A46]">{c.classCode}</span>
                    </div>
                    <h3 className="mt-1 text-lg font-bold text-[#172A46]">{c.name}</h3>
                    <p className="text-xs text-[#475569]">
                      {c.memberCount ?? 0} siswa terdaftar · {c.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClass(c)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus Kelas
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STUDENTS LIST */}
        {activeTab === 'students' && (
          <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-bold text-[#172A46]">
                Daftar & Perkembangan Siswa ({students.length})
              </h2>
              <button
                type="button"
                onClick={handleExportReportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] px-3.5 py-2 text-xs font-bold text-[#172A46] hover:bg-[#E2E8F0] transition-colors"
              >
                <Download className="h-3.5 w-3.5" /> Unduh Laporan CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D4DCE8] text-xs font-semibold text-[#475569]">
                    <th className="py-2.5 pr-4">Nama Siswa</th>
                    <th className="py-2.5 pr-4">NIS</th>
                    <th className="py-2.5 pr-4">Kelas</th>
                    <th className="py-2.5 pr-4">Asal Sekolah</th>
                    <th className="py-2.5 pr-4 text-right">Game</th>
                    <th className="py-2.5 pr-4 text-right">Total Poin</th>
                    <th className="py-2.5 pr-4 text-right">Akurasi</th>
                    <th className="py-2.5 text-right">Lencana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F7]">
                  {students.map((s) => (
                    <tr key={`${s.id}-${s.className}`}>
                      <td className="py-3 pr-4 font-semibold text-[#172A46]">{s.fullName}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-[#475569]">{s.studentIdCode}</td>
                      <td className="py-3 pr-4 text-[#334155]">{s.className}</td>
                      <td className="py-3 pr-4 text-xs text-[#475569]">{s.schoolName || '-'}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{s.gamesPlayed}</td>
                      <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-[#C2410C]">
                        {s.totalPoints}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums">{s.averageAccuracy}%</td>
                      <td className="py-3 text-right font-mono tabular-nums">{s.badgesCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* GAME MANAGEMENT & ASSIGNMENTS */}
        {activeTab === 'games' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#172A46]">
                Manajemen Permainan Edukasi ({games.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingGameId(null);
                  setShowGameForm((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#172A46] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                <Plus className="h-4 w-4" /> Buat Permainan Baru
              </button>
            </div>

            {showGameForm && (
              <form
                onSubmit={handleSaveGame}
                className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-4 shadow-xs"
              >
                <h3 className="text-base font-bold text-[#172A46]">
                  {editingGameId ? 'Edit Permainan' : 'Konfigurasi Permainan Baru'}
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Judul Permainan *</label>
                    <input
                      type="text"
                      value={gameTitle}
                      onChange={(e) => setGameTitle(e.target.value)}
                      required
                      placeholder="Contoh: Petualangan Ekosistem Kelas 5"
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Mata Pelajaran</label>
                    <select
                      value={gameSubjectId}
                      onChange={(e) => setGameSubjectId(e.target.value)}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Kelas SD</label>
                    <select
                      value={gameGrade}
                      onChange={(e) => setGameGrade(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6].map((g) => (
                        <option key={g} value={g}>
                          Kelas {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Mode Permainan</label>
                    <select
                      value={gameMode}
                      onChange={(e) => setGameMode(e.target.value as GameMode)}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    >
                      <option value="classic">Classic Word Rescue</option>
                      <option value="phrase">Phrase Rescue</option>
                      <option value="picture">Picture Word Rescue</option>
                      <option value="definition">Definition Challenge</option>
                      <option value="synonym">Synonym Challenge</option>
                      <option value="antonym">Antonym Challenge</option>
                      <option value="sentence">Sentence Completion</option>
                      <option value="english_vocab">English Vocabulary</option>
                      <option value="team_battle">Team Battle</option>
                      <option value="daily_challenge">Daily Word Challenge</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Lingkungan 3D</label>
                    <select
                      value={gameEnv}
                      onChange={(e) => setGameEnv(e.target.value as AdventureEnvironment)}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    >
                      <option value="komodo_island">Pulau Komodo</option>
                      <option value="tropical_forest">Hutan Tropis</option>
                      <option value="ancient_temple">Candi Kuno</option>
                      <option value="underwater_world">Dunia Bawah Laut</option>
                      <option value="mountain_adventure">Petualangan Gunung</option>
                      <option value="space_exploration">Jelajah Antariksa</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Kesulitan & Status</label>
                    <div className="flex gap-2">
                      <select
                        value={gameDiff}
                        onChange={(e) => setGameDiff(e.target.value as DifficultyLevel)}
                        className="flex-1 rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                      >
                        <option value="mudah">Mudah</option>
                        <option value="sedang">Sedang</option>
                        <option value="sulit">Sulit</option>
                      </select>
                      <select
                        value={gameStatus}
                        onChange={(e) => setGameStatus(e.target.value as 'published' | 'draft')}
                        className="flex-1 rounded-xl border border-[#CBD5E1] px-2.5 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                      >
                        <option value="published">Terbit</option>
                        <option value="draft">Draf</option>
                      </select>
                    </div>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={gameDesc}
                  onChange={(e) => setGameDesc(e.target.value)}
                  placeholder="Deskripsi singkat permainan untuk siswa..."
                  className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Batas Kesalahan</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={gameAttempts}
                      onChange={(e) => setGameAttempts(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172A46] mb-1">Waktu/Soal (dtk)</label>
                    <input
                      type="number"
                      min={15}
                      max={180}
                      value={gameTimer}
                      onChange={(e) => setGameTimer(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#172A46] mb-2">
                    Pilih Soal untuk Paket Permainan ({selectedQuestionIds.length} dipilih; kosongkan untuk otomatis mengambil soal mapel ini)
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-[#CBD5E1] p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {questions
                      .filter((q) => q.subjectId === gameSubjectId)
                      .slice(0, 24)
                      .map((q) => {
                        const checked = selectedQuestionIds.includes(q.id);
                        return (
                          <label
                            key={q.id}
                            className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-[#EEF2F7] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedQuestionIds((prev) =>
                                  checked ? prev.filter((id) => id !== q.id) : [...prev, q.id],
                                )
                              }
                            />
                            <span className="font-mono font-bold text-[#172A46]">{q.hiddenAnswer}</span>
                            <span className="truncate text-[#475569]">— {q.clue}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGameForm(false)}
                    className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#334155] hover:bg-[#EEF2F7]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#172A46] px-5 py-2 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
                  >
                    Simpan Permainan
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {games.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#C2410C]">
                      {g.subjectName} · Kelas {g.gradeLevel} ·{' '}
                      {g.status === 'published' ? 'Terbit' : 'Draf'}
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#172A46]">{g.title}</h3>
                    <p className="mt-1 text-xs text-[#475569]">{g.description}</p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#EEF2F7] pt-3">
                    <button
                      type="button"
                      onClick={() => onPreviewGame(g.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#172A46] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#0F1D33] transition-colors"
                    >
                      <Play className="h-3.5 w-3.5" /> Pratinjau
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartLive(g.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#F59E0B]/50 bg-[#FEF3C7] px-2.5 py-1.5 text-xs font-bold text-[#92400E] hover:bg-[#FDE68A] transition-colors"
                    >
                      <Radio className="h-3.5 w-3.5" /> Live PIN
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.duplicateGame(g.id);
                        await loadAll();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#EEF2F7]"
                    >
                      <Copy className="h-3.5 w-3.5" /> Salin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGameId(g.id);
                        setGameTitle(g.title);
                        setGameDesc(g.description);
                        setGameSubjectId(g.subjectId);
                        setGameGrade(g.gradeLevel);
                        setGameMode(g.gameMode);
                        setGameEnv(g.environment);
                        setGameDiff(g.difficulty);
                        setGameStatus(g.status);
                        setSelectedQuestionIds(g.questionIds);
                        setShowGameForm(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#EEF2F7]"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    {g.creatorId === user.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteGame(g.id);
                          await loadAll();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Assign Game to Class */}
            <form
              onSubmit={handleCreateAssignment}
              className="rounded-2xl border border-[#D4DCE8] bg-white p-5 space-y-4 shadow-xs"
            >
              <h3 className="text-base font-bold text-[#172A46]">
                Tugaskan Game ke Kelas ({assignments.length} Tugas Aktif)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  value={assignGameId}
                  onChange={(e) => setAssignGameId(e.target.value)}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
                <select
                  value={assignClassId}
                  onChange={(e) => setAssignClassId(e.target.value)}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={assignDueDate}
                  onChange={(e) => setAssignDueDate(e.target.value)}
                  className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#C2410C] px-4 py-2 text-sm font-bold text-white hover:bg-[#9A3412] transition-colors"
                >
                  Terbitkan Tugas
                </button>
              </div>
            </form>
          </div>
        )}

        {/* QUESTION STUDIO */}
        {activeTab === 'studio' && (
          <QuestionStudio subjects={subjects} onQuestionsChanged={loadAll} />
        )}

        {/* LIVE CLASSROOM */}
        {activeTab === 'live' && (
          <div className="space-y-4">
            {liveSession ? (
              <LiveClassroomHost
                initialState={liveSession}
                hostUser={user}
                onClose={() => setLiveSession(null)}
              />
            ) : (
              <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-4 shadow-xs">
                <h2 className="text-lg font-bold text-[#172A46]">
                  Mulai Sesi Kelas Langsung (Live Classroom)
                </h2>
                <p className="text-sm text-[#475569]">
                  Pilih paket permainan untuk menghasilkan PIN unik 6 digit dan mainkan secara serentak bersama siswa di kelas.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {games.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleStartLive(g.id)}
                      className="rounded-xl border border-[#CBD5E1] bg-[#EEF2F7] p-4 text-left hover:border-[#172A46] hover:bg-[#E2E8F0] transition-colors"
                    >
                      <div className="text-xs font-semibold text-[#C2410C]">{g.subjectName}</div>
                      <div className="mt-1 text-sm font-bold text-[#172A46]">{g.title}</div>
                      <div className="mt-2 text-xs font-bold text-[#B45309]">Buat PIN Sesi →</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* REPORTS & ANALYTICS */}
        {activeTab === 'reports' && reports && (
          <div className="space-y-6">
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#172A46]">
                Laporan Penilaian & Analisis Kesulitan Soal
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportReportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-bold text-[#172A46] hover:bg-[#EEF2F7] transition-colors"
                >
                  <Download className="h-4 w-4" /> Ekspor CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#172A46] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F1D33] transition-colors"
                >
                  <Printer className="h-4 w-4" /> Cetak / Simpan PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs">
                <h3 className="text-base font-bold text-[#172A46]">
                  Akurasi Soal & Soal Tersulit
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#D4DCE8] text-[#475569]">
                        <th className="py-2 pr-3">Soal</th>
                        <th className="py-2 pr-3">Jawaban</th>
                        <th className="py-2 pr-3 text-right">Dijawab</th>
                        <th className="py-2 text-right">Akurasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F7]">
                      {reports.questionAccuracy.map((qa) => (
                        <tr key={qa.id}>
                          <td className="py-2.5 pr-3 font-medium text-[#172A46]">{qa.title}</td>
                          <td className="py-2.5 pr-3 font-mono font-bold">{qa.hidden_answer}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{qa.attempts}x</td>
                          <td className="py-2.5 text-right font-mono font-bold tabular-nums text-[#047857]">
                            {qa.accuracy_pct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-2xl border border-[#D4DCE8] bg-white p-5 shadow-xs">
                <h3 className="text-base font-bold text-[#172A46]">
                  Huruf yang Paling Sering Salah Ditebak
                </h3>
                {reports.missedLetters.length === 0 ? (
                  <p className="mt-4 text-xs text-[#475569]">
                    Belum ada catatan huruf meleset dari sesi permainan.
                  </p>
                ) : (
                  <div className="mt-4 grid grid-cols-4 gap-3">
                    {reports.missedLetters.map((ml) => (
                      <div
                        key={ml.letter}
                        className="rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7] p-3 text-center"
                      >
                        <div className="font-mono text-2xl font-extrabold text-[#92400E]">
                          {ml.letter}
                        </div>
                        <div className="text-xs text-[#78350F] tabular-nums">{ml.count} kali</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Delete Class Confirmation Modal */}
      {confirmDeleteClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D33]/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#D4DCE8] bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-[#172A46]">Hapus Kelas?</h3>
            <p className="mt-2 text-sm text-[#475569]">
              Kelas <strong>{confirmDeleteClass.name}</strong> beserta keanggotaannya akan dihapus. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteClass(null)}
                className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#334155] hover:bg-[#EEF2F7]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteClass}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-sm font-bold text-white hover:bg-[#B91C1C]"
              >
                Ya, Hapus Kelas
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
