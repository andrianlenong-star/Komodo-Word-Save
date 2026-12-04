export type UserRole = 'super_admin' | 'teacher' | 'student';

export type KomodoEmotion =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'encouraging'
  | 'worried'
  | 'angry'
  | 'victory'
  | 'defeat'
  | 'learning';

export type AdventureEnvironment =
  | 'komodo_island'
  | 'tropical_forest'
  | 'ancient_temple'
  | 'underwater_world'
  | 'mountain_adventure'
  | 'space_exploration';

export type GameMode =
  | 'classic'
  | 'phrase'
  | 'picture'
  | 'definition'
  | 'synonym'
  | 'antonym'
  | 'sentence'
  | 'english_vocab'
  | 'team_battle'
  | 'daily_challenge';

export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  displayName: string;
  role: UserRole;
  studentIdCode?: string;
  avatarUrl?: string;
  gradeLevel?: number;
  schoolName?: string;
  createdAt: string;
}

export interface StudentDisambiguationCandidate {
  id: string;
  fullName: string;
  gradeLevel: number;
  schoolName: string;
  studentIdCode: string;
  className: string;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  description: string;
  colorHex: string;
  isActive: boolean;
}

export interface TopicItem {
  id: string;
  subjectId: string;
  name: string;
  gradeLevel: number;
}

export interface QuestionItem {
  id: string;
  title: string;
  hiddenAnswer: string;
  category: string;
  subjectId: string;
  subjectName?: string;
  gradeLevel: number;
  difficulty: DifficultyLevel;
  clue: string;
  explanation: string;
  imageKey?: string | null;
  imageUrl?: string | null;
  audioText?: string | null;
  learningObjective: string;
  points: number;
  timeLimitSeconds: number;
  allowedAttempts: number;
  gameMode: GameMode;
  creatorId: string;
  creatorName?: string;
  isPublic: boolean;
  status: 'published' | 'draft';
  createdAt: string;
}

export interface ScoringRules {
  correctLetterPoints: number;
  completeWordBonus: number;
  completePhraseBonus: number;
  noMistakeBonus: number;
  timeBonusPerSecond: number;
}

export interface GameConfig {
  id: string;
  title: string;
  description: string;
  creatorId: string;
  creatorName?: string;
  subjectId: string;
  subjectName?: string;
  gradeLevel: number;
  gameMode: GameMode;
  environment: AdventureEnvironment;
  difficulty: DifficultyLevel;
  maxQuestions: number;
  timeLimitSeconds: number;
  allowedAttempts: number;
  allowHints: boolean;
  allowSkip: boolean;
  soundEnabled: boolean;
  musicEnabled: boolean;
  language: 'id' | 'en';
  visibility: 'public' | 'class_only' | 'private';
  status: 'published' | 'draft';
  scoringRules: ScoringRules;
  questionIds: string[];
  scheduledAt?: string | null;
  createdAt: string;
}

export interface ClassroomItem {
  id: string;
  name: string;
  gradeLevel: number;
  classCode: string;
  teacherId: string;
  description: string;
  memberCount?: number;
  createdAt: string;
}

export interface StudentProgressSummary {
  id: string;
  fullName: string;
  displayName: string;
  email: string;
  studentIdCode: string;
  className: string;
  gradeLevel: number;
  schoolName?: string;
  gamesPlayed: number;
  totalPoints: number;
  averageAccuracy: number;
  badgesCount: number;
}

export interface AssignmentItem {
  id: string;
  gameId: string;
  gameTitle: string;
  classId: string;
  className: string;
  teacherId: string;
  dueDate?: string | null;
  maxAttempts: number;
  status: 'active' | 'closed';
  createdAt: string;
}

export interface AchievementItem {
  id: string;
  code: string;
  name: string;
  description: string;
  iconKey: string;
  tier: 'bronze' | 'silver' | 'gold' | 'emerald';
  unlocked?: boolean;
  unlockedAt?: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  className: string;
  totalPoints: number;
  accuracy: number;
  gamesPlayed: number;
}

export interface LiveParticipant {
  id: string;
  userId?: string | null;
  displayName: string;
  teamName?: string;
  score: number;
  correctCount: number;
  wrongCount: number;
  currentQuestionIndex: number;
  finishedCurrent: boolean;
  connected: boolean;
}

export interface LiveSessionState {
  pin: string;
  gameId: string;
  gameTitle: string;
  environment: AdventureEnvironment;
  hostId: string;
  status: 'lobby' | 'active' | 'paused' | 'ended';
  currentQuestionIndex: number;
  totalQuestions: number;
  questionStartedAt: number | null;
  timeLimitSeconds: number;
  allowedAttempts: number;
  currentQuestion: Omit<QuestionItem, 'hiddenAnswer' | 'explanation'> & {
    maskedPattern: string;
    wordLength: number;
  } | null;
  revealedAnswer?: string;
  revealedExplanation?: string;
  participants: LiveParticipant[];
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface AppSettings {
  appName: string;
  defaultAllowedAttempts: number;
  defaultTimeLimitSeconds: number;
  aiEnabled: boolean;
  allowPublicRegistration: boolean;
  maintenanceMode: boolean;
}
