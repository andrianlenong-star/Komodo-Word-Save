import type { DifficultyLevel, GameMode } from '../types/index';

export interface ParsedBulkQuestion {
  title: string;
  hiddenAnswer: string;
  category: string;
  gradeLevel: number;
  difficulty: DifficultyLevel;
  clue: string;
  explanation: string;
  gameMode: GameMode;
  isDuplicate?: boolean;
  validationError?: string;
}

export function splitCsvLine(line: string, delimiter = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseBulkQuestionsText(
  rawText: string,
  existingAnswers: string[] = [],
): ParsedBulkQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';') && !firstLine.includes(',')
      ? ';'
      : ',';

  const existingNormalized = new Set(
    existingAnswers.map((a) => a.trim().toUpperCase()),
  );
  const seenInBatch = new Set<string>();
  const parsed: ParsedBulkQuestion[] = [];

  lines.forEach((line, index) => {
    const cols = splitCsvLine(line, delimiter);
    if (
      index === 0 &&
      (cols[0]?.toLowerCase() === 'jawaban' ||
        cols[0]?.toLowerCase() === 'answer' ||
        cols[0]?.toLowerCase() === 'judul' ||
        cols[0]?.toLowerCase() === 'title')
    ) {
      return;
    }

    // Format: Jawaban, Petunjuk, Penjelasan, Kategori, Kelas (1-6), Kesulitan (mudah/sedang/sulit), Judul
    const hiddenAnswer = (cols[0] ?? '').toUpperCase().replace(/[^A-Z0-9\s-]/g, '').trim();
    const clue = (cols[1] ?? '').trim();
    const explanation = (cols[2] ?? '').trim();
    const category = (cols[3] ?? 'Kosakata').trim() || 'Kosakata';
    const gradeParsed = Number.parseInt(cols[4] ?? '4', 10);
    const gradeLevel = Number.isFinite(gradeParsed) ? Math.min(6, Math.max(1, gradeParsed)) : 4;
    const diffRaw = (cols[5] ?? 'sedang').toLowerCase().trim();
    const difficulty: DifficultyLevel =
      diffRaw === 'mudah' || diffRaw === 'sulit' ? diffRaw : 'sedang';
    const title = (cols[6] ?? `${category} - ${hiddenAnswer}`).trim();

    let validationError: string | undefined;
    if (!hiddenAnswer || !/[A-Z]/.test(hiddenAnswer)) {
      validationError = 'Jawaban tersembunyi harus berisi huruf A-Z.';
    } else if (clue.length < 4) {
      validationError = 'Petunjuk soal terlalu singkat.';
    }

    const isDuplicate =
      existingNormalized.has(hiddenAnswer) || seenInBatch.has(hiddenAnswer);
    if (hiddenAnswer) {
      seenInBatch.add(hiddenAnswer);
    }

    parsed.push({
      title,
      hiddenAnswer,
      category,
      gradeLevel,
      difficulty,
      clue,
      explanation: explanation || `Jawaban yang benar adalah ${hiddenAnswer}.`,
      gameMode: hiddenAnswer.includes(' ') ? 'phrase' : 'classic',
      isDuplicate,
      validationError,
    });
  });

  return parsed;
}

export function generateQuestionImportTemplateCsv(): string {
  const rows = [
    ['Jawaban', 'Petunjuk', 'Penjelasan', 'Kategori', 'Kelas', 'Kesulitan', 'Judul'],
    [
      'BANTING TULANG',
      'Ungkapan yang berarti seseorang sangat rajin bekerja.',
      'Banting tulang merupakan idiom yang berarti bekerja keras.',
      'Idiom',
      '5',
      'sedang',
      'Idiom Kerja Keras',
    ],
    [
      'FOTOSINTESIS',
      'Proses tumbuhan hijau membuat makanan dengan bantuan cahaya matahari.',
      'Fotosintesis terjadi pada kloroplas daun menggunakan air dan karbon dioksida.',
      'Biologi Dasar',
      '4',
      'sedang',
      'Proses Makanan Tumbuhan',
    ],
  ];
  return rows
    .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

export function generateStudentImportTemplateCsv(): string {
  return [
    'Nama Lengkap,Nama Panggilan,Asal Sekolah,NIS,Kelas',
    'Budi Santoso,Budi,SD Negeri Harapan Bangsa,NIS-2026-101,5',
    'Siti Aisyah,Aisyah,SD Negeri Harapan Bangsa,NIS-2026-102,5',
  ].join('\n');
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsvString(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
}
