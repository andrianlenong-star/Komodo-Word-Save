import { GoogleGenAI, Type } from '@google/genai';
import type { DifficultyLevel, GameMode } from '../src/types/index.js';

export interface AiQuestionRequest {
  subjectName: string;
  gradeLevel: number;
  topic: string;
  count: number;
  difficulty: DifficultyLevel;
  learningObjective: string;
  language: 'id' | 'en';
}

export interface GeneratedQuestionDraft {
  title: string;
  hiddenAnswer: string;
  category: string;
  clue: string;
  explanation: string;
  learningObjective: string;
  gameMode: GameMode;
}

export async function generateEducationalQuestionsWithGemini(
  input: AiQuestionRequest,
): Promise<GeneratedQuestionDraft[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada panel Secrets. Silakan atur kunci API Gemini di Settings > Secrets terlebih dahulu.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const clampedCount = Math.min(10, Math.max(1, Number(input.count) || 3));
  const clampedGrade = Math.min(6, Math.max(1, Number(input.gradeLevel) || 4));

  const prompt = `Buatlah ${clampedCount} soal permainan tebak kata edukasi (gaya HangARoo / Word Rescue) yang ramah anak dan sesuai Kurikulum Merdeka untuk siswa Sekolah Dasar (SD) Kelas ${clampedGrade}.
Mata Pelajaran: ${input.subjectName}
Topik: ${input.topic}
Tingkat Kesulitan: ${input.difficulty}
Tujuan Pembelajaran: ${input.learningObjective || 'Memahami kosakata dan konsep utama topik'}
Bahasa Soal & Penjelasan: ${input.language === 'en' ? 'English clues with clear Indonesian context for Indonesian SD students' : 'Bahasa Indonesia yang jelas, santun, dan mudah dipahami siswa SD'}

ATURAN KETAT:
1. "hiddenAnswer" HARUS hanya berupa huruf kapital A-Z (boleh spasi untuk frasa 2-3 kata), tanpa angka atau tanda baca, panjang 4 sampai 20 karakter.
2. "clue" harus jelas, mendidik, tidak ambigu, dan tidak membocorkan kata jawaban secara langsung.
3. "explanation" harus menjelaskan konsep jawaban secara edukatif dalam 1-2 kalimat ramah siswa SD.
4. "gameMode" pilih salah satu dari: "classic", "phrase", "definition", "synonym", "antonym", "sentence", "english_vocab".`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Anda adalah pakar kurikulum Sekolah Dasar Indonesia yang menyusun soal permainan tebak kata edukatif, akurat secara ilmiah, bebas kekerasan, dan aman untuk anak kelas 1-6 SD.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Judul singkat soal' },
            hiddenAnswer: {
              type: Type.STRING,
              description: 'Jawaban kata atau frasa dalam huruf kapital A-Z dan spasi saja',
            },
            category: { type: Type.STRING, description: 'Sub-kategori topik soal' },
            clue: { type: Type.STRING, description: 'Petunjuk atau pertanyaan tebak kata' },
            explanation: { type: Type.STRING, description: 'Penjelasan edukatif setelah soal terjawab' },
            learningObjective: { type: Type.STRING, description: 'Tujuan pembelajaran ringkas' },
            gameMode: { type: Type.STRING, description: 'Salah satu mode: classic, phrase, definition, synonym, antonym, sentence, english_vocab' },
          },
          required: ['title', 'hiddenAnswer', 'category', 'clue', 'explanation'],
        },
      },
    },
  });

  const raw = (response.text ?? '[]').trim();
  const parsed = JSON.parse(raw) as Array<Partial<GeneratedQuestionDraft>>;
  const validModes = new Set<GameMode>([
    'classic',
    'phrase',
    'definition',
    'synonym',
    'antonym',
    'sentence',
    'english_vocab',
  ]);

  return parsed
    .map((item) => {
      const cleanedAnswer = String(item.hiddenAnswer ?? '')
        .toUpperCase()
        .replace(/[^A-Z\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const mode: GameMode = validModes.has(item.gameMode as GameMode)
        ? (item.gameMode as GameMode)
        : cleanedAnswer.includes(' ')
          ? 'phrase'
          : 'classic';
      return {
        title: String(item.title ?? input.topic).trim(),
        hiddenAnswer: cleanedAnswer,
        category: String(item.category ?? input.topic).trim(),
        clue: String(item.clue ?? '').trim(),
        explanation: String(item.explanation ?? '').trim(),
        learningObjective: String(item.learningObjective ?? input.learningObjective).trim(),
        gameMode: mode,
      };
    })
    .filter((q) => q.hiddenAnswer.length >= 2 && q.clue.length >= 4);
}
