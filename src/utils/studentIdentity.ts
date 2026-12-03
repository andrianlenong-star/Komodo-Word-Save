export interface StudentAuthInput {
  fullName: string;
  gradeLevel: number | string;
  schoolName: string;
}

export interface NormalizedStudentIdentity {
  fullName: string;
  displayName: string;
  gradeLevel: number;
  schoolName: string;
  normalizedName: string;
  normalizedSchool: string;
}

export interface StudentValidationResult {
  valid: boolean;
  error?: string;
  data?: NormalizedStudentIdentity;
}

/**
 * Collapses repeated whitespace and trims edges while preserving readable casing.
 */
export function cleanDisplayText(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes a student name for duplicate checking and login matching:
 * trims edges, collapses repeated spaces, strips punctuation noise, and lowercases.
 */
export function normalizeStudentName(value: unknown): string {
  return cleanDisplayText(value)
    .toLowerCase()
    .replace(/[.,'`’"()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes an elementary school name so minor spacing/punctuation/abbreviation differences
 * (e.g., "SDN 01 Pagi", "sdn  01 pagi", "S.D.N. 01 Pagi", "SD N 01 Pagi") match consistently.
 */
export function normalizeSchoolName(value: unknown): string {
  let normalized = cleanDisplayText(value)
    .toLowerCase()
    .replace(/[.,'`’"()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Normalize common Indonesian elementary school prefixes
  normalized = normalized
    .replace(/^s\s+d\s+n\b/, 'sdn')
    .replace(/^sd\s+n\b/, 'sdn')
    .replace(/^sd\s+negeri\b/, 'sd negeri')
    .replace(/^s\s+d\s+negeri\b/, 'sd negeri')
    .replace(/^sd\s+it\b/, 'sdit')
    .replace(/^s\s+d\b/, 'sd');

  return normalized.replace(/\s+/g, ' ').trim();
}

/**
 * Validates and normalizes the 3-field student identity payload (Nama Lengkap, Kelas, Asal Sekolah).
 */
export function validateStudentAuthInput(input: Partial<StudentAuthInput>): StudentValidationResult {
  const fullName = cleanDisplayText(input.fullName);
  const schoolName = cleanDisplayText(input.schoolName);
  const grade = Number(input.gradeLevel);

  if (!fullName && !schoolName) {
    return {
      valid: false,
      error: 'Nama lengkap, kelas, dan asal sekolah wajib diisi.',
    };
  }
  if (!fullName) {
    return {
      valid: false,
      error: 'Nama lengkap wajib diisi.',
    };
  }
  if (fullName.length < 2) {
    return {
      valid: false,
      error: 'Nama lengkap minimal 2 huruf.',
    };
  }
  if (!Number.isInteger(grade) || grade < 1 || grade > 6) {
    return {
      valid: false,
      error: 'Pilih kelas antara Kelas 1 sampai Kelas 6.',
    };
  }
  if (!schoolName) {
    return {
      valid: false,
      error: 'Asal sekolah wajib diisi.',
    };
  }
  if (schoolName.length < 2) {
    return {
      valid: false,
      error: 'Asal sekolah minimal 2 karakter.',
    };
  }

  const normalizedName = normalizeStudentName(fullName);
  const normalizedSchool = normalizeSchoolName(schoolName);
  if (normalizedName.length < 2 || normalizedSchool.length < 2) {
    return {
      valid: false,
      error: 'Nama lengkap dan asal sekolah harus berisi huruf atau angka yang valid.',
    };
  }

  const displayName = fullName.split(' ')[0] || fullName;

  return {
    valid: true,
    data: {
      fullName,
      displayName,
      gradeLevel: grade,
      schoolName,
      normalizedName,
      normalizedSchool,
    },
  };
}

/**
 * Masks internal placeholder emails so student accounts never display synthetic system addresses.
 */
export function sanitizePublicEmail(email: unknown): string {
  const raw = String(email ?? '').trim();
  if (!raw || raw.endsWith('@no-email.eduzone.local')) {
    return '';
  }
  return raw;
}
