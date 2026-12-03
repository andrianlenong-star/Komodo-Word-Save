import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  DifficultyLevel,
  GameMode,
  QuestionItem,
  SubjectItem,
} from '../../types/index';
import {
  generateQuestionImportTemplateCsv,
  parseBulkQuestionsText,
  toCsvString,
  type ParsedBulkQuestion,
} from '../../utils/csvUtils';

interface QuestionStudioProps {
  subjects: SubjectItem[];
  onQuestionsChanged?: () => void;
}

export const QuestionStudio: React.FC<QuestionStudioProps> = ({
  subjects,
  onQuestionsChanged,
}) => {
  const [tab, setTab] = useState<'bank' | 'manual' | 'bulk' | 'ai'>('bank');
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Filters
  const [filterSubject, setFilterSubject] = useState('');
  const [filterGrade, setFilterGrade] = useState(0);
  const [filterDiff, setFilterDiff] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchText, setSearchText] = useState('');

  // Manual Creator / Editor
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [hiddenAnswer, setHiddenAnswer] = useState('');
  const [category, setCategory] = useState('Kosakata');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? 'sub-bindo');
  const [gradeLevel, setGradeLevel] = useState(5);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('sedang');
  const [clue, setClue] = useState('');
  const [explanation, setExplanation] = useState('');
  const [learningObjective, setLearningObjective] = useState('');
  const [points, setPoints] = useState(100);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(60);
  const [allowedAttempts, setAllowedAttempts] = useState(4);
  const [gameMode, setGameMode] = useState<GameMode>('classic');
  const [imageKey, setImageKey] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [status, setStatus] = useState<'published' | 'draft'>('published');

  // Bulk Importer
  const [bulkText, setBulkText] = useState('');
  const [bulkSubjectId, setBulkSubjectId] = useState(subjects[0]?.id ?? 'sub-bindo');
  const [bulkPreview, setBulkPreview] = useState<ParsedBulkQuestion[]>([]);

  // AI Generator
  const [aiSubjectId, setAiSubjectId] = useState(subjects[0]?.id ?? 'sub-bindo');
  const [aiGrade, setAiGrade] = useState(5);
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(3);
  const [aiDifficulty, setAiDifficulty] = useState<DifficultyLevel>('sedang');
  const [aiObjective, setAiObjective] = useState('');
  const [aiLanguage, setAiLanguage] = useState<'id' | 'en'>('id');
  const [aiDrafts, setAiDrafts] = useState<
    Array<{
      title: string;
      hiddenAnswer: string;
      category: string;
      clue: string;
      explanation: string;
      learningObjective: string;
      gameMode: GameMode;
    }>
  >([]);
  const [aiLoading, setAiLoading] = useState(false);

  const loadQuestions = async () => {
    setLoading(true);
    try {
      const res = await api.getQuestions({
        subjectId: filterSubject || undefined,
        gradeLevel: filterGrade || undefined,
        difficulty: filterDiff || undefined,
        status: filterStatus || undefined,
        search: searchText || undefined,
      });
      setQuestions(res.questions);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal memuat bank soal.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [filterSubject, filterGrade, filterDiff, filterStatus, searchText]);

  const resetManualForm = () => {
    setEditingId(null);
    setTitle('');
    setHiddenAnswer('');
    setCategory('Kosakata');
    setSubjectId(subjects[0]?.id ?? 'sub-bindo');
    setGradeLevel(5);
    setDifficulty('sedang');
    setClue('');
    setExplanation('');
    setLearningObjective('');
    setPoints(100);
    setTimeLimitSeconds(60);
    setAllowedAttempts(4);
    setGameMode('classic');
    setImageKey('');
    setIsPublic(true);
    setStatus('published');
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const payload = {
        title: title.trim() || hiddenAnswer.trim(),
        hiddenAnswer: hiddenAnswer.trim().toUpperCase(),
        category,
        subjectId,
        gradeLevel,
        difficulty,
        clue,
        explanation,
        learningObjective,
        points,
        timeLimitSeconds,
        allowedAttempts,
        gameMode,
        imageKey: imageKey || null,
        isPublic,
        status,
      };
      if (editingId) {
        await api.updateQuestion(editingId, payload);
        setFeedback({ type: 'ok', msg: 'Soal berhasil diperbarui.' });
      } else {
        await api.createQuestion(payload);
        setFeedback({ type: 'ok', msg: 'Soal baru berhasil disimpan ke Bank Soal.' });
      }
      resetManualForm();
      setTab('bank');
      await loadQuestions();
      onQuestionsChanged?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal menyimpan soal.',
      });
    }
  };

  const handleEditQuestion = (q: QuestionItem) => {
    setEditingId(q.id);
    setTitle(q.title);
    setHiddenAnswer(q.hiddenAnswer);
    setCategory(q.category);
    setSubjectId(q.subjectId);
    setGradeLevel(q.gradeLevel);
    setDifficulty(q.difficulty);
    setClue(q.clue);
    setExplanation(q.explanation);
    setLearningObjective(q.learningObjective);
    setPoints(q.points);
    setTimeLimitSeconds(q.timeLimitSeconds);
    setAllowedAttempts(q.allowedAttempts);
    setGameMode(q.gameMode);
    setImageKey(q.imageKey ?? '');
    setIsPublic(q.isPublic);
    setStatus(q.status);
    setTab('manual');
  };

  const handleDuplicateQuestion = async (q: QuestionItem) => {
    try {
      await api.createQuestion({
        ...q,
        title: `${q.title} (Salinan)`,
        status: 'draft',
      });
      setFeedback({ type: 'ok', msg: `Soal "${q.title}" berhasil diduplikasi.` });
      await loadQuestions();
      onQuestionsChanged?.();
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menduplikasi.' });
    }
  };

  const handleDeleteQuestion = async (q: QuestionItem) => {
    try {
      await api.deleteQuestion(q.id);
      setFeedback({ type: 'ok', msg: `Soal "${q.title}" dihapus.` });
      await loadQuestions();
      onQuestionsChanged?.();
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menghapus soal.' });
    }
  };

  const handleDownloadTemplate = () => {
    const csv = generateQuestionImportTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template-impor-soal-eduzone.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportQuestionsCsv = () => {
    const csv = toCsvString(
      ['Jawaban', 'Petunjuk', 'Penjelasan', 'Kategori', 'Kelas', 'Kesulitan', 'Judul'],
      questions.map((q) => [
        q.hiddenAnswer,
        q.clue,
        q.explanation,
        q.category,
        q.gradeLevel,
        q.difficulty,
        q.title,
      ]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bank-soal-eduzone.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleParseBulk = (text: string) => {
    setBulkText(text);
    const existingAnswers = questions.map((q) => q.hiddenAnswer);
    setBulkPreview(parseBulkQuestionsText(text, existingAnswers));
  };

  const handleUploadBulkFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleParseBulk(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  };

  const handleSaveBulk = async () => {
    const valid = bulkPreview.filter((item) => !item.validationError && !item.isDuplicate);
    if (valid.length === 0) {
      setFeedback({ type: 'err', msg: 'Tidak ada soal valid non-duplikat untuk disimpan.' });
      return;
    }
    try {
      const res = await api.bulkCreateQuestions(bulkSubjectId, valid);
      setFeedback({ type: 'ok', msg: `${res.inserted} soal berhasil diimpor ke Bank Soal.` });
      setBulkText('');
      setBulkPreview([]);
      setTab('bank');
      await loadQuestions();
      onQuestionsChanged?.();
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal impor massal.' });
    }
  };

  const handleGenerateAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setAiLoading(true);
    try {
      const res = await api.generateAiQuestions({
        subjectId: aiSubjectId,
        gradeLevel: aiGrade,
        topic: aiTopic,
        count: aiCount,
        difficulty: aiDifficulty,
        learningObjective: aiObjective,
        language: aiLanguage,
      });
      setAiDrafts(res.drafts);
      setFeedback({
        type: 'ok',
        msg: `Gemini AI menghasilkan ${res.drafts.length} draf soal. Silakan periksa atau ubah sebelum disimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal membuat soal dengan AI.',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveAiDrafts = async () => {
    if (aiDrafts.length === 0) return;
    try {
      const res = await api.bulkCreateQuestions(
        aiSubjectId,
        aiDrafts.map((d) => ({
          ...d,
          gradeLevel: aiGrade,
          difficulty: aiDifficulty,
        })),
      );
      setFeedback({ type: 'ok', msg: `${res.inserted} soal AI berhasil diterbitkan ke Bank Soal.` });
      setAiDrafts([]);
      setTab('bank');
      await loadQuestions();
      onQuestionsChanged?.();
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Gagal menyimpan draf AI.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Studio Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-1">
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === 'bank' ? 'bg-[#172A46] text-white shadow-xs' : 'text-[#172A46] hover:bg-white/60'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Bank Soal ({questions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              resetManualForm();
              setTab('manual');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === 'manual' ? 'bg-[#172A46] text-white shadow-xs' : 'text-[#172A46] hover:bg-white/60'
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> Buat Soal Manual
          </button>
          <button
            type="button"
            onClick={() => setTab('bulk')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === 'bulk' ? 'bg-[#172A46] text-white shadow-xs' : 'text-[#172A46] hover:bg-white/60'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Impor Massal CSV
          </button>
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === 'ai' ? 'bg-[#172A46] text-white shadow-xs' : 'text-[#172A46] hover:bg-white/60'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Generator Soal AI
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportQuestionsCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#172A46] hover:bg-[#EEF2F7] transition-colors"
        >
          <Download className="h-3.5 w-3.5" /> Ekspor CSV
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* TAB 1: SEARCHABLE QUESTION BANK */}
      {tab === 'bank' && (
        <div className="rounded-2xl border border-[#D4DCE8] bg-white p-5 space-y-4 shadow-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari jawaban, petunjuk, atau topik..."
                className="w-full rounded-xl border border-[#CBD5E1] py-2 pl-9 pr-3 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
            >
              <option value="">Semua Mata Pelajaran</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={filterGrade}
              onChange={(e) => setFilterGrade(Number(e.target.value))}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
            >
              <option value={0}>Semua Kelas (1–6)</option>
              {[1, 2, 3, 4, 5, 6].map((g) => (
                <option key={g} value={g}>
                  Kelas {g} SD
                </option>
              ))}
            </select>
            <select
              value={filterDiff}
              onChange={(e) => setFilterDiff(e.target.value)}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
            >
              <option value="">Semua Kesulitan</option>
              <option value="mudah">Mudah</option>
              <option value="sedang">Sedang</option>
              <option value="sulit">Sulit</option>
            </select>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-[#475569]">Memuat bank soal...</div>
          ) : questions.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#475569]">
              Belum ada soal yang cocok dengan filter pencarian.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D4DCE8] text-xs font-semibold text-[#475569]">
                    <th className="py-2.5 pr-4">Jawaban Tersembunyi</th>
                    <th className="py-2.5 pr-4">Petunjuk</th>
                    <th className="py-2.5 pr-4">Mapel / Kelas</th>
                    <th className="py-2.5 pr-4">Kesulitan / Status</th>
                    <th className="py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F7]">
                  {questions.slice(0, 40).map((q) => (
                    <tr key={q.id}>
                      <td className="py-3 pr-4 font-mono font-bold text-[#172A46]">
                        {q.hiddenAnswer}
                      </td>
                      <td className="py-3 pr-4 max-w-md text-[#334155]">{q.clue}</td>
                      <td className="py-3 pr-4 text-xs text-[#475569] whitespace-nowrap">
                        {q.subjectName} · Kelas {q.gradeLevel}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#475569] capitalize whitespace-nowrap">
                        {q.difficulty} · {q.status === 'published' ? 'Terbit' : 'Draf'}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditQuestion(q)}
                            title="Ubah soal"
                            aria-label={`Ubah ${q.title}`}
                            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#EEF2F7] hover:text-[#172A46]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateQuestion(q)}
                            title="Duplikasi soal"
                            aria-label={`Duplikasi ${q.title}`}
                            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#EEF2F7] hover:text-[#172A46]"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q)}
                            title="Hapus soal"
                            aria-label={`Hapus ${q.title}`}
                            className="rounded-lg p-1.5 text-[#DC2626] hover:bg-[#FEF2F2]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MANUAL QUESTION CREATOR */}
      {tab === 'manual' && (
        <form
          onSubmit={handleSaveManual}
          className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-4 shadow-xs"
        >
          <h3 className="text-lg font-bold text-[#172A46]">
            {editingId ? 'Edit Soal' : 'Buat Soal Baru Secara Manual'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">
                Jawaban Tersembunyi (A–Z) *
              </label>
              <input
                type="text"
                value={hiddenAnswer}
                onChange={(e) => setHiddenAnswer(e.target.value.toUpperCase())}
                placeholder="Contoh: BANTING TULANG"
                required
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 font-mono text-sm uppercase focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Judul Soal</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Idiom Kerja Keras"
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Kategori / Topik</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Mata Pelajaran</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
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
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Kelas (1–6)</label>
              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value))}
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
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Tingkat Kesulitan</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sulit">Sulit</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172A46] mb-1">
              Petunjuk / Pertanyaan Soal *
            </label>
            <textarea
              rows={2}
              value={clue}
              onChange={(e) => setClue(e.target.value)}
              placeholder="Contoh: Ungkapan yang berarti seseorang sangat rajin bekerja."
              required
              className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172A46] mb-1">
              Penjelasan Edukatif (Ditampilkan Setelah Jawaban Terungkap)
            </label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Contoh: Banting tulang merupakan idiom yang berarti bekerja keras..."
              className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Mode Soal</label>
              <select
                value={gameMode}
                onChange={(e) => setGameMode(e.target.value as GameMode)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                <option value="classic">Classic</option>
                <option value="phrase">Phrase</option>
                <option value="picture">Picture</option>
                <option value="definition">Definition</option>
                <option value="synonym">Synonym</option>
                <option value="antonym">Antonym</option>
                <option value="sentence">Sentence</option>
                <option value="english_vocab">English Vocab</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Ilustrasi Gambar</label>
              <select
                value={imageKey}
                onChange={(e) => setImageKey(e.target.value)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                <option value="">Tanpa Gambar</option>
                <option value="elephant">Gajah (Elephant)</option>
                <option value="pineapple">Nanas (Pineapple)</option>
                <option value="train">Kereta Api</option>
                <option value="butterfly">Kupu-kupu</option>
                <option value="airplane">Pesawat</option>
                <option value="triangle">Segitiga</option>
                <option value="cube">Kubus</option>
                <option value="plant">Tumbuhan</option>
                <option value="saturn">Planet Saturnus</option>
                <option value="sun">Matahari</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Poin</label>
              <input
                type="number"
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Batas Waktu (dtk)</label>
              <input
                type="number"
                value={timeLimitSeconds}
                onChange={(e) => setTimeLimitSeconds(Number(e.target.value))}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Kesempatan Salah</label>
              <input
                type="number"
                min={1}
                max={10}
                value={allowedAttempts}
                onChange={(e) => setAllowedAttempts(Number(e.target.value))}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-4 text-xs font-semibold text-[#172A46]">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                Bagikan ke Guru Lain (Publik)
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'published' | 'draft')}
                className="rounded-lg border border-[#CBD5E1] px-2.5 py-1 focus:border-[#172A46] focus:outline-none"
              >
                <option value="published">Terbitkan</option>
                <option value="draft">Simpan sebagai Draf</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetManualForm}
                  className="rounded-xl border border-[#CBD5E1] px-4 py-2.5 text-sm font-semibold text-[#334155] hover:bg-[#EEF2F7]"
                >
                  Batal Edit
                </button>
              )}
              <button
                type="submit"
                className="rounded-xl bg-[#172A46] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                {editingId ? 'Simpan Perubahan' : 'Simpan Soal'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: BULK QUESTION IMPORTER */}
      {tab === 'bulk' && (
        <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#172A46]">Impor Soal Massal (CSV / Teks)</h3>
              <p className="text-xs text-[#475569]">
                Format kolom: Jawaban, Petunjuk, Penjelasan, Kategori, Kelas, Kesulitan, Judul
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#F59E0B]/50 bg-[#FEF3C7] px-3.5 py-2 text-xs font-bold text-[#92400E] hover:bg-[#FDE68A] transition-colors"
              >
                <Download className="h-3.5 w-3.5" /> Unduh Templat CSV
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#172A46] hover:bg-[#EEF2F7] transition-colors">
                <Upload className="h-3.5 w-3.5" /> Unggah File CSV
                <input type="file" accept=".csv,.tsv,.txt" onChange={handleUploadBulkFile} className="hidden" />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">
                Mata Pelajaran Tujuan
              </label>
              <select
                value={bulkSubjectId}
                onChange={(e) => setBulkSubjectId(e.target.value)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => handleParseBulk(e.target.value)}
            placeholder={`Tempel teks CSV atau klik Unduh Templat untuk melihat contoh format...\nContoh:\n"METAMORFOSIS","Perubahan bentuk hewan selama masa pertumbuhan","Kupu-kupu mengalami metamorfosis sempurna.","Biologi",4,sedang,"Metamorfosis"`}
            className="w-full rounded-xl border border-[#CBD5E1] p-3 font-mono text-xs focus:border-[#172A46] focus:outline-none"
          />

          {bulkPreview.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#172A46]">
                Pratinjau Impor ({bulkPreview.filter((p) => !p.validationError && !p.isDuplicate).length} siap disimpan,{' '}
                {bulkPreview.filter((p) => p.isDuplicate).length} duplikat terdeteksi)
              </div>
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[#CBD5E1]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EEF2F7]">
                    <tr>
                      <th className="p-2.5 text-[#475569]">Jawaban</th>
                      <th className="p-2.5 text-[#475569]">Petunjuk</th>
                      <th className="p-2.5 text-[#475569]">Kelas</th>
                      <th className="p-2.5 text-[#475569]">Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F7]">
                    {bulkPreview.map((row, i) => (
                      <tr key={i}>
                        <td className="p-2.5 font-mono font-bold text-[#172A46]">{row.hiddenAnswer || '-'}</td>
                        <td className="p-2.5 text-[#334155]">{row.clue}</td>
                        <td className="p-2.5 text-[#475569]">Kelas {row.gradeLevel}</td>
                        <td className="p-2.5">
                          {row.validationError ? (
                            <span className="text-[#B91C1C] font-semibold">{row.validationError}</span>
                          ) : row.isDuplicate ? (
                            <span className="text-[#B45309] font-semibold">Duplikat (dilewati)</span>
                          ) : (
                            <span className="text-[#047857] font-semibold">Valid</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={handleSaveBulk}
                className="rounded-xl bg-[#172A46] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] transition-colors"
              >
                Simpan Soal Valid ke Bank Soal
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AI QUESTION GENERATOR */}
      {tab === 'ai' && (
        <div className="rounded-2xl border border-[#D4DCE8] bg-white p-6 space-y-5 shadow-xs">
          <div>
            <h3 className="text-lg font-bold text-[#172A46]">Asisten Pembuat Soal AI</h3>
            <p className="text-xs text-[#475569]">
              Hasilkan draf soal ramah siswa SD sesuai topik dan capaian pembelajaran, lalu sunting sebelum diterbitkan.
            </p>
          </div>

          <form onSubmit={handleGenerateAi} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Mata Pelajaran</label>
              <select
                value={aiSubjectId}
                onChange={(e) => setAiSubjectId(e.target.value)}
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
                value={aiGrade}
                onChange={(e) => setAiGrade(Number(e.target.value))}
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
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Topik Materi *</label>
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Contoh: Siklus Air / Hewan Langka"
                required
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Jumlah Soal (1–10)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={aiCount}
                onChange={(e) => setAiCount(Number(e.target.value))}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Tingkat Kesulitan</label>
              <select
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as DifficultyLevel)}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sulit">Sulit</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172A46] mb-1">Bahasa Soal</label>
              <select
                value={aiLanguage}
                onChange={(e) => setAiLanguage(e.target.value as 'id' | 'en')}
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              >
                <option value="id">Bahasa Indonesia</option>
                <option value="en">English (untuk SD)</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-[#172A46] mb-1">
                Tujuan Pembelajaran (Opsional)
              </label>
              <input
                type="text"
                value={aiObjective}
                onChange={(e) => setAiObjective(e.target.value)}
                placeholder="Contoh: Siswa mampu mengenali istilah ilmiah tahapan daur air."
                className="w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm focus:border-[#172A46] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#172A46] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F1D33] disabled:opacity-60 transition-colors"
              >
                <Sparkles className="h-4 w-4 text-[#FCD34D]" />
                {aiLoading ? 'Menyusun Soal dengan AI...' : 'Buat Draf Soal AI'}
              </button>
            </div>
          </form>

          {aiDrafts.length > 0 && (
            <div className="space-y-4 border-t border-[#D4DCE8] pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-[#172A46]">
                  Draf Soal AI (Dapat Diedit Sebelum Terbit)
                </h4>
                <button
                  type="button"
                  onClick={handleSaveAiDrafts}
                  className="rounded-xl bg-[#C2410C] px-4 py-2 text-xs font-bold text-white hover:bg-[#9A3412] transition-colors"
                >
                  Terbitkan Semua ke Bank Soal
                </button>
              </div>
              {aiDrafts.map((d, idx) => (
                <div key={idx} className="rounded-xl border border-[#D4DCE8] bg-[#EEF2F7] p-4 space-y-2">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      value={d.hiddenAnswer}
                      onChange={(e) =>
                        setAiDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, hiddenAnswer: e.target.value.toUpperCase() } : item,
                          ),
                        )
                      }
                      className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-mono text-sm font-bold text-[#172A46]"
                    />
                    <input
                      type="text"
                      value={d.category}
                      onChange={(e) =>
                        setAiDrafts((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, category: e.target.value } : item)),
                        )
                      }
                      className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setAiDrafts((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg border border-[#FECACA] bg-white px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      Hapus Draf
                    </button>
                  </div>
                  <input
                    type="text"
                    value={d.clue}
                    onChange={(e) =>
                      setAiDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, clue: e.target.value } : item)),
                      )
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={d.explanation}
                    onChange={(e) =>
                      setAiDrafts((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, explanation: e.target.value } : item,
                        ),
                      )
                    }
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#475569]"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
