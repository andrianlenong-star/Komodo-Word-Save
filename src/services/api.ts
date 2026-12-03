import type {
  AchievementItem,
  AppSettings,
  AssignmentItem,
  AuditLogItem,
  ClassroomItem,
  DifficultyLevel,
  GameConfig,
  GameMode,
  LeaderboardEntry,
  LiveSessionState,
  QuestionItem,
  StudentDisambiguationCandidate,
  StudentProgressSummary,
  SubjectItem,
  UserProfile,
} from '../types/index';
import type { QuestionOutcome } from '../utils/gameEngine';

// Session token held strictly in JS memory (never localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export type StudentLoginResponse =
  | { requiresDisambiguation?: false; token: string; user: UserProfile }
  | {
      requiresDisambiguation: true;
      error: string;
      candidates: StudentDisambiguationCandidate[];
    };

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Auth (Teacher & Admin)
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    displayName?: string;
    role: 'teacher' | 'student';
    gradeLevel?: number;
    classCode?: string;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Auth (Student passwordless / email-less)
  studentRegister: (payload: {
    fullName: string;
    gradeLevel: number;
    schoolName: string;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/student-register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  studentLogin: async (payload: {
    fullName: string;
    gradeLevel: number;
    schoolName: string;
    selectedStudentId?: string;
  }): Promise<StudentLoginResponse> => {
    const res = await fetch('/api/auth/student-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data?.requiresDisambiguation) {
      return {
        requiresDisambiguation: true,
        error: String(data.error || 'Pilih akun siswa kamu.'),
        candidates: Array.isArray(data.candidates) ? data.candidates : [],
      };
    }
    if (!res.ok) {
      throw new Error(data.error || `Permintaan gagal (${res.status})`);
    }
    return data as { token: string; user: UserProfile };
  },

  me: () => apiFetch<{ user: UserProfile }>('/api/auth/me'),

  // Public Catalog
  getPublicCatalog: () =>
    apiFetch<{
      subjects: SubjectItem[];
      games: GameConfig[];
      leaderboard: LeaderboardEntry[];
      stats: { totalQuestions: number; totalGames: number; totalStudents: number };
    }>('/api/public/catalog'),

  // Play
  getGameForPlay: (gameId: string) =>
    apiFetch<{ game: GameConfig; questions: QuestionItem[] }>(`/api/play/games/${gameId}`),

  getQuickModeQuestions: (mode: GameMode, subjectId?: string, grade?: number) => {
    const params = new URLSearchParams();
    if (subjectId) params.set('subjectId', subjectId);
    if (grade) params.set('grade', String(grade));
    const q = params.toString();
    return apiFetch<{ questions: QuestionItem[] }>(
      `/api/play/quick-mode/${mode}${q ? `?${q}` : ''}`,
    );
  },

  submitRun: (payload: {
    gameId?: string;
    subjectId?: string;
    outcomes: QuestionOutcome[];
  }) =>
    apiFetch<{
      verifiedScore: number;
      accuracy: number;
      questionsCorrect: number;
      questionsTotal: number;
      newlyUnlocked: string[];
    }>('/api/play/submit-run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Student
  getStudentDashboard: () =>
    apiFetch<{
      classes: Array<ClassroomItem & { teacher_name: string }>;
      assignments: Array<
        AssignmentItem & {
          game_title: string;
          game_description: string;
          environment: string;
          game_mode: GameMode;
          class_name: string;
          subject_name: string;
        }
      >;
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
    }>('/api/student/dashboard'),

  joinClassByCode: (classCode: string) =>
    apiFetch<{ ok: boolean; className: string }>('/api/student/join-class', {
      method: 'POST',
      body: JSON.stringify({ classCode }),
    }),

  // Teacher: Classes & Students
  getClasses: () => apiFetch<{ classes: ClassroomItem[] }>('/api/classes'),

  createClass: (payload: { name: string; gradeLevel: number; description?: string }) =>
    apiFetch<{ classroom: ClassroomItem }>('/api/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateClass: (id: string, payload: { name: string; gradeLevel: number; description?: string }) =>
    apiFetch<{ ok: boolean }>(`/api/classes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteClass: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/classes/${id}`, { method: 'DELETE' }),

  getTeacherStudents: () =>
    apiFetch<{ students: Array<StudentProgressSummary & { classId: string | null }> }>(
      '/api/teacher/students',
    ),

  addStudentToClass: (
    classId: string,
    payload: {
      fullName: string;
      displayName?: string;
      email?: string;
      schoolName?: string;
      studentIdCode?: string;
    },
  ) =>
    apiFetch<{ ok: boolean; studentId: string }>(`/api/classes/${classId}/students`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bulkImportStudents: (
    classId: string,
    rows: Array<{
      fullName: string;
      displayName?: string;
      email?: string;
      schoolName?: string;
      studentIdCode?: string;
    }>,
  ) =>
    apiFetch<{ ok: boolean; added: number }>(`/api/classes/${classId}/students/bulk`, {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }),

  removeStudentFromClass: (classId: string, studentId: string) =>
    apiFetch<{ ok: boolean }>(`/api/classes/${classId}/students/${studentId}`, {
      method: 'DELETE',
    }),

  // Question Studio
  getQuestions: (filters?: {
    subjectId?: string;
    gradeLevel?: number;
    difficulty?: string;
    status?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId) params.set('subjectId', filters.subjectId);
    if (filters?.gradeLevel) params.set('gradeLevel', String(filters.gradeLevel));
    if (filters?.difficulty) params.set('difficulty', filters.difficulty);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    return apiFetch<{ questions: QuestionItem[] }>(`/api/questions${qs ? `?${qs}` : ''}`);
  },

  createQuestion: (payload: Partial<QuestionItem>) =>
    apiFetch<{ question: QuestionItem }>('/api/questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bulkCreateQuestions: (subjectId: string, questions: Array<Partial<QuestionItem>>) =>
    apiFetch<{ ok: boolean; inserted: number }>('/api/questions/bulk', {
      method: 'POST',
      body: JSON.stringify({ subjectId, questions }),
    }),

  updateQuestion: (id: string, payload: Partial<QuestionItem>) =>
    apiFetch<{ ok: boolean }>(`/api/questions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteQuestion: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/questions/${id}`, { method: 'DELETE' }),

  generateAiQuestions: (payload: {
    subjectId: string;
    gradeLevel: number;
    topic: string;
    count: number;
    difficulty: DifficultyLevel;
    learningObjective: string;
    language: 'id' | 'en';
  }) =>
    apiFetch<{
      drafts: Array<{
        title: string;
        hiddenAnswer: string;
        category: string;
        clue: string;
        explanation: string;
        learningObjective: string;
        gameMode: GameMode;
      }>;
    }>('/api/ai/generate-questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Games & Assignments
  getTeacherGames: () => apiFetch<{ games: GameConfig[] }>('/api/games'),

  createGame: (payload: Partial<GameConfig>) =>
    apiFetch<{ game: GameConfig }>('/api/games', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGame: (id: string, payload: Partial<GameConfig>) =>
    apiFetch<{ ok: boolean }>(`/api/games/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  duplicateGame: (id: string) =>
    apiFetch<{ ok: boolean; id: string }>(`/api/games/${id}/duplicate`, {
      method: 'POST',
    }),

  deleteGame: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/games/${id}`, { method: 'DELETE' }),

  getAssignments: () =>
    apiFetch<{
      assignments: Array<{
        id: string;
        game_id: string;
        game_title: string;
        class_id: string;
        class_name: string;
        due_date: string | null;
        max_attempts: number;
        status: string;
      }>;
    }>('/api/assignments'),

  createAssignment: (payload: {
    gameId: string;
    classId: string;
    dueDate?: string;
    maxAttempts?: number;
  }) =>
    apiFetch<{ ok: boolean; id: string }>('/api/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Live Classroom
  createLiveSession: (gameId: string) =>
    apiFetch<{ state: LiveSessionState }>('/api/live/create', {
      method: 'POST',
      body: JSON.stringify({ gameId }),
    }),

  getLiveSession: (pin: string) =>
    apiFetch<{ state: LiveSessionState }>(`/api/live/${encodeURIComponent(pin)}`),

  // Teacher Reports
  getTeacherReports: () =>
    apiFetch<{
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
    }>('/api/reports/teacher'),

  // Super Admin
  getAdminOverview: () =>
    apiFetch<{
      users: Array<UserProfile & { isActive: boolean }>;
      subjects: SubjectItem[];
      settings: AppSettings;
      auditLogs: AuditLogItem[];
    }>('/api/admin/overview'),

  adminCreateUser: (payload: {
    email: string;
    password: string;
    fullName: string;
    displayName?: string;
    role: string;
    gradeLevel?: number;
  }) =>
    apiFetch<{ ok: boolean }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateUser: (id: string, payload: { role: string; isActive: boolean }) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminCreateSubject: (payload: {
    code: string;
    name: string;
    description: string;
    colorHex: string;
  }) =>
    apiFetch<{ ok: boolean }>('/api/admin/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateSettings: (payload: AppSettings) =>
    apiFetch<{ ok: boolean }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
