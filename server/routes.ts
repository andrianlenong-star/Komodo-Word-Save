import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  hashPassword,
  optionalAuth,
  requireAuth,
  requireRole,
  signAuthToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.js';
import { db, writeAuditLog } from './db.js';
import { generateEducationalQuestionsWithGemini } from './gemini.js';
import { createLiveRoom, getLiveRoomState } from './realtime.js';
import { SlidingWindowRateLimiter } from './rateLimiter.js';
import type { QuestionItem, UserRole } from '../src/types/index.js';
import {
  cleanDisplayText,
  normalizeSchoolName,
  normalizeStudentName,
  sanitizePublicEmail,
  validateStudentAuthInput,
} from '../src/utils/studentIdentity.js';

const authIpBurstLimiter = new SlidingWindowRateLimiter(60, 60 * 1000);
const failedLoginLimiter = new SlidingWindowRateLimiter(8, 5 * 60 * 1000);

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function mapUserProfile(user: Record<string, unknown>) {
  return {
    id: String(user.id),
    email: sanitizePublicEmail(user.email),
    fullName: String(user.full_name),
    displayName: String(user.display_name),
    role: String(user.role) as UserRole,
    studentIdCode: user.student_id_code ? String(user.student_id_code) : undefined,
    gradeLevel: user.grade_level ? Number(user.grade_level) : undefined,
    schoolName: user.school_name ? String(user.school_name) : undefined,
    avatarUrl: user.avatar_url ? String(user.avatar_url) : undefined,
    createdAt: String(user.created_at),
  };
}

function mapQuestionRow(r: Record<string, unknown>): QuestionItem {
  return {
    id: String(r.id),
    title: String(r.title),
    hiddenAnswer: String(r.hidden_answer),
    category: String(r.category),
    subjectId: String(r.subject_id),
    subjectName: r.subject_name ? String(r.subject_name) : undefined,
    gradeLevel: Number(r.grade_level),
    difficulty: r.difficulty as QuestionItem['difficulty'],
    clue: String(r.clue),
    explanation: String(r.explanation),
    imageKey: r.image_key ? String(r.image_key) : null,
    imageUrl: r.image_url ? String(r.image_url) : null,
    audioText: r.audio_text ? String(r.audio_text) : null,
    learningObjective: String(r.learning_objective ?? ''),
    points: Number(r.points),
    timeLimitSeconds: Number(r.time_limit_seconds),
    allowedAttempts: Number(r.allowed_attempts),
    gameMode: r.game_mode as QuestionItem['gameMode'],
    creatorId: String(r.creator_id),
    creatorName: r.creator_name ? String(r.creator_name) : undefined,
    isPublic: Boolean(r.is_public),
    status: r.status as 'published' | 'draft',
    createdAt: String(r.created_at),
  };
}

function mapGameRow(r: Record<string, unknown>) {
  let scoringRules = {
    correctLetterPoints: 10,
    completeWordBonus: 50,
    completePhraseBonus: 100,
    noMistakeBonus: 30,
    timeBonusPerSecond: 1,
  };
  try {
    scoringRules = JSON.parse(String(r.scoring_rules));
  } catch {
    // use defaults
  }
  const qIds = db
    .prepare('SELECT question_id FROM game_questions WHERE game_id = ? ORDER BY sort_order ASC')
    .all(String(r.id)) as Array<{ question_id: string }>;

  return {
    id: String(r.id),
    title: String(r.title),
    description: String(r.description),
    creatorId: String(r.creator_id),
    creatorName: r.creator_name ? String(r.creator_name) : undefined,
    subjectId: String(r.subject_id),
    subjectName: r.subject_name ? String(r.subject_name) : undefined,
    gradeLevel: Number(r.grade_level),
    gameMode: r.game_mode,
    environment: r.environment,
    difficulty: r.difficulty,
    maxQuestions: Number(r.max_questions),
    timeLimitSeconds: Number(r.time_limit_seconds),
    allowedAttempts: Number(r.allowed_attempts),
    allowHints: Boolean(r.allow_hints),
    allowSkip: Boolean(r.allow_skip),
    soundEnabled: Boolean(r.sound_enabled),
    musicEnabled: Boolean(r.music_enabled),
    language: r.language,
    visibility: r.visibility,
    status: r.status,
    scoringRules,
    questionIds: qIds.map((q) => q.question_id),
    scheduledAt: r.scheduled_at ? String(r.scheduled_at) : null,
    createdAt: String(r.created_at),
  };
}

export function registerRoutes(app: Express) {
  // ==================== HEALTH ====================
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'EduZone Komodo Word Rescue' });
  });

  // ==================== AUTHENTICATION ====================
  // Teacher & Admin Email + Password Login (unchanged behavior + rate limiting)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!authIpBurstLimiter.consume(`ip:${clientIp}`).allowed) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan autentikasi. Silakan tunggu sebentar dan coba lagi.',
      });
      return;
    }

    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const failKey = `pw:${clientIp}:${normalizedEmail}`;
    if (failedLoginLimiter.isLimited(failKey)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk yang gagal. Silakan tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    const user = db
      .prepare('SELECT * FROM profiles WHERE lower(email) = lower(?) AND is_active = 1')
      .get(normalizedEmail) as Record<string, unknown> | undefined;

    if (!user || !verifyPassword(String(password), String(user.password_hash))) {
      failedLoginLimiter.consume(failKey);
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    failedLoginLimiter.reset(failKey);
    const role = String(user.role) as UserRole;
    const token = signAuthToken({
      userId: String(user.id),
      role,
      displayName: String(user.display_name),
    });

    writeAuditLog(
      String(user.id),
      String(user.full_name),
      role,
      'USER_LOGIN',
      'profile',
      String(user.id),
      `Masuk ke sistem sebagai ${role}.`,
    );

    res.json({
      token,
      user: mapUserProfile(user),
    });
  });

  // Teacher (and legacy email) registration
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!authIpBurstLimiter.consume(`ip:${clientIp}`).allowed) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan pendaftaran. Silakan tunggu sebentar dan coba lagi.',
      });
      return;
    }

    const settings = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as {
      allow_public_registration: number;
    };
    if (!settings?.allow_public_registration) {
      res.status(403).json({ error: 'Pendaftaran mandiri sedang dinonaktifkan oleh administrator.' });
      return;
    }

    const { email, password, fullName, displayName, role, gradeLevel, classCode, schoolName } = req.body ?? {};
    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'Nama lengkap, email, dan kata sandi wajib diisi.' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }

    // Public registration only allows teacher or student (never super_admin)
    const safeRole: UserRole = role === 'teacher' ? 'teacher' : 'student';
    const existing = db
      .prepare('SELECT id FROM profiles WHERE lower(email) = lower(?)')
      .get(String(email).trim());
    if (existing) {
      res.status(409).json({ error: 'Email sudah terdaftar.' });
      return;
    }

    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const cleanFull = cleanDisplayText(fullName);
    const cleanDisplay = cleanDisplayText(displayName || cleanFull.split(' ')[0]);
    const studentCode = safeRole === 'student' ? `NIS-${Math.floor(10000 + Math.random() * 89999)}` : null;
    const grade = safeRole === 'student' ? Math.min(6, Math.max(1, Number(gradeLevel) || 4)) : null;
    const cleanSchool =
      safeRole === 'student' ? cleanDisplayText(schoolName) || 'SD Negeri Harapan Bangsa' : null;

    db.prepare(
      `INSERT INTO profiles (id, email, password_hash, full_name, display_name, role, student_id_code, grade_level, school_name, normalized_name, normalized_school)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      String(email).trim(),
      hashPassword(String(password)),
      cleanFull,
      cleanDisplay,
      safeRole,
      studentCode,
      grade,
      cleanSchool,
      safeRole === 'student' ? normalizeStudentName(cleanFull) : null,
      safeRole === 'student' && cleanSchool ? normalizeSchoolName(cleanSchool) : null,
    );

    // Optional class join code during student registration
    if (safeRole === 'student' && classCode) {
      const cls = db
        .prepare('SELECT id FROM classes WHERE upper(class_code) = upper(?)')
        .get(String(classCode).trim()) as { id: string } | undefined;
      if (cls) {
        db.prepare('INSERT OR IGNORE INTO class_members (id, class_id, student_id) VALUES (?, ?, ?)').run(
          crypto.randomUUID(),
          cls.id,
          id,
        );
      }
    }

    const token = signAuthToken({ userId: id, role: safeRole, displayName: cleanDisplay });
    writeAuditLog(id, cleanFull, safeRole, 'USER_REGISTER', 'profile', id, `Pendaftaran akun ${safeRole}.`);

    const createdUser = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({
      token,
      user: mapUserProfile(createdUser),
    });
  });

  // Student-only simplified registration (Nama Lengkap, Kelas 1-6, Asal Sekolah; NO email, NO password)
  app.post('/api/auth/student-register', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!authIpBurstLimiter.consume(`ip:${clientIp}`).allowed) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan pendaftaran. Silakan tunggu sebentar dan coba lagi.',
      });
      return;
    }

    const settings = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as {
      allow_public_registration: number;
    };
    if (!settings?.allow_public_registration) {
      res.status(403).json({ error: 'Pendaftaran siswa mandiri sedang dinonaktifkan oleh administrator.' });
      return;
    }

    const validation = validateStudentAuthInput({
      fullName: req.body?.fullName,
      gradeLevel: req.body?.gradeLevel,
      schoolName: req.body?.schoolName,
    });
    if (!validation.valid || !validation.data) {
      res.status(400).json({ error: validation.error || 'Data pendaftaran siswa belum lengkap.' });
      return;
    }

    const { fullName, displayName, gradeLevel, schoolName, normalizedName, normalizedSchool } =
      validation.data;

    // Prevent duplicate student registration using normalized (name, grade, school)
    const duplicate = db
      .prepare(
        `SELECT id FROM profiles
         WHERE role = 'student'
           AND grade_level = ?
           AND normalized_name = ?
           AND normalized_school = ?
         LIMIT 1`,
      )
      .get(gradeLevel, normalizedName, normalizedSchool) as { id: string } | undefined;

    if (duplicate) {
      res.status(409).json({
        error:
          'Siswa dengan nama, kelas, dan asal sekolah tersebut sudah terdaftar. Silakan masuk melalui menu Masuk.',
      });
      return;
    }

    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const syntheticInternalEmail = `student+${id}@no-email.eduzone.local`;
    const studentCode = `NIS-${gradeLevel}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    db.prepare(
      `INSERT INTO profiles (
         id, email, password_hash, full_name, display_name, role,
         student_id_code, grade_level, school_name, normalized_name, normalized_school
       ) VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?, ?, ?)`,
    ).run(
      id,
      syntheticInternalEmail,
      '!passwordless-student!',
      fullName,
      displayName,
      studentCode,
      gradeLevel,
      schoolName,
      normalizedName,
      normalizedSchool,
    );

    const token = signAuthToken({
      userId: id,
      role: 'student',
      displayName,
    });

    writeAuditLog(
      id,
      fullName,
      'student',
      'STUDENT_REGISTER',
      'profile',
      id,
      `Pendaftaran siswa baru: ${fullName} (Kelas ${gradeLevel}, ${schoolName}).`,
    );

    const createdUser = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({
      token,
      user: mapUserProfile(createdUser),
    });
  });

  // Student-only simplified login (Nama Lengkap, Kelas 1-6, Asal Sekolah; NO email, NO password)
  app.post('/api/auth/student-login', (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    if (!authIpBurstLimiter.consume(`ip:${clientIp}`).allowed) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk. Silakan tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const validation = validateStudentAuthInput({
      fullName: req.body?.fullName,
      gradeLevel: req.body?.gradeLevel,
      schoolName: req.body?.schoolName,
    });
    if (!validation.valid || !validation.data) {
      res.status(400).json({ error: validation.error || 'Lengkapi nama lengkap, kelas, dan asal sekolah.' });
      return;
    }

    const { gradeLevel, normalizedName, normalizedSchool } = validation.data;
    const failKey = `student:${clientIp}:${gradeLevel}:${normalizedName}:${normalizedSchool}`;

    if (failedLoginLimiter.isLimited(failKey)) {
      res.status(429).json({
        error:
          'Terlalu banyak percobaan masuk siswa untuk data ini. Silakan tunggu beberapa menit atau minta bantuan guru.',
      });
      return;
    }

    const matches = db
      .prepare(
        `SELECT p.*,
                COALESCE(GROUP_CONCAT(c.name, ', '), 'Belum Masuk Kelas') as class_names
         FROM profiles p
         LEFT JOIN class_members cm ON cm.student_id = p.id
         LEFT JOIN classes c ON c.id = cm.class_id
         WHERE p.role = 'student'
           AND p.is_active = 1
           AND p.grade_level = ?
           AND p.normalized_name = ?
           AND p.normalized_school = ?
         GROUP BY p.id
         ORDER BY p.created_at ASC`,
      )
      .all(gradeLevel, normalizedName, normalizedSchool) as Array<Record<string, unknown>>;

    if (matches.length === 0) {
      failedLoginLimiter.consume(failKey);
      res.status(404).json({
        error:
          'Data siswa tidak ditemukan. Silakan periksa kembali nama, kelas, dan asal sekolah atau lakukan pendaftaran terlebih dahulu.',
      });
      return;
    }

    let selectedStudent: Record<string, unknown> | undefined;
    if (matches.length === 1) {
      selectedStudent = matches[0];
    } else {
      const requestedId = req.body?.selectedStudentId ? String(req.body.selectedStudentId).trim() : '';
      if (requestedId) {
        selectedStudent = matches.find((m) => String(m.id) === requestedId);
      }

      if (!selectedStudent) {
        res.status(409).json({
          requiresDisambiguation: true,
          error:
            'Ditemukan lebih dari satu akun siswa dengan nama, kelas, dan asal sekolah yang sama. Pilih akun berdasarkan kelas/NIS kamu atau minta bantuan guru.',
          candidates: matches.map((m) => ({
            id: String(m.id),
            fullName: String(m.full_name),
            gradeLevel: Number(m.grade_level),
            schoolName: String(m.school_name ?? ''),
            studentIdCode: m.student_id_code ? String(m.student_id_code) : '-',
            className: m.class_names ? String(m.class_names) : 'Belum Masuk Kelas',
          })),
        });
        return;
      }
    }

    failedLoginLimiter.reset(failKey);
    const token = signAuthToken({
      userId: String(selectedStudent.id),
      role: 'student',
      displayName: String(selectedStudent.display_name),
    });

    writeAuditLog(
      String(selectedStudent.id),
      String(selectedStudent.full_name),
      'student',
      'STUDENT_LOGIN',
      'profile',
      String(selectedStudent.id),
      `Siswa masuk ke sistem (Kelas ${selectedStudent.grade_level}, ${selectedStudent.school_name ?? '-'}).`,
    );

    res.json({
      token,
      user: mapUserProfile(selectedStudent),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = db.prepare('SELECT * FROM profiles WHERE id = ? AND is_active = 1').get(req.user!.userId) as
      | Record<string, unknown>
      | undefined;
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    res.json({
      user: mapUserProfile(user),
    });
  });

  // ==================== PUBLIC CATALOG & GAME LAUNCH ====================
  app.get('/api/public/catalog', (_req: Request, res: Response) => {
    const subjects = db.prepare('SELECT * FROM subjects WHERE is_active = 1').all();
    const games = db
      .prepare(
        `SELECT g.*, s.name as subject_name, p.full_name as creator_name
         FROM games g
         JOIN subjects s ON s.id = g.subject_id
         JOIN profiles p ON p.id = g.creator_id
         WHERE g.status = 'published' AND g.visibility = 'public'
         ORDER BY g.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const leaderboard = db
      .prepare(
        `SELECT
           p.id as user_id,
           p.display_name,
           COALESCE(c.name, 'Umum') as class_name,
           SUM(ss.score) as total_points,
           ROUND(AVG(ss.accuracy)) as accuracy,
           COUNT(ss.id) as games_played
         FROM student_scores ss
         JOIN profiles p ON p.id = ss.student_id
         LEFT JOIN class_members cm ON cm.student_id = p.id
         LEFT JOIN classes c ON c.id = cm.class_id
         GROUP BY p.id
         ORDER BY total_points DESC
         LIMIT 15`,
      )
      .all() as Array<Record<string, unknown>>;

    const stats = {
      totalQuestions: (db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number }).c,
      totalGames: (db.prepare("SELECT COUNT(*) as c FROM games WHERE status = 'published'").get() as { c: number }).c,
      totalStudents: (db.prepare("SELECT COUNT(*) as c FROM profiles WHERE role = 'student'").get() as { c: number }).c,
    };

    res.json({
      subjects: subjects.map((s: Record<string, unknown>) => ({
        id: String(s.id),
        code: String(s.code),
        name: String(s.name),
        description: String(s.description),
        colorHex: String(s.color_hex),
        isActive: Boolean(s.is_active),
      })),
      games: games.map(mapGameRow),
      leaderboard: leaderboard.map((row, idx) => ({
        rank: idx + 1,
        userId: String(row.user_id),
        displayName: String(row.display_name),
        className: String(row.class_name),
        totalPoints: Number(row.total_points),
        accuracy: Number(row.accuracy),
        gamesPlayed: Number(row.games_played),
      })),
      stats,
    });
  });

  app.get('/api/play/games/:id', (req: Request, res: Response) => {
    const game = db
      .prepare(
        `SELECT g.*, s.name as subject_name, p.full_name as creator_name
         FROM games g
         JOIN subjects s ON s.id = g.subject_id
         JOIN profiles p ON p.id = g.creator_id
         WHERE g.id = ?`,
      )
      .get(req.params.id) as Record<string, unknown> | undefined;

    if (!game) {
      res.status(404).json({ error: 'Permainan tidak ditemukan.' });
      return;
    }

    let questionRows = db
      .prepare(
        `SELECT q.*, s.name as subject_name
         FROM game_questions gq
         JOIN questions q ON q.id = gq.question_id
         JOIN subjects s ON s.id = q.subject_id
         WHERE gq.game_id = ?
         ORDER BY gq.sort_order ASC`,
      )
      .all(req.params.id) as Array<Record<string, unknown>>;

    if (questionRows.length === 0) {
      questionRows = db
        .prepare(
          `SELECT q.*, s.name as subject_name
           FROM questions q
           JOIN subjects s ON s.id = q.subject_id
           WHERE q.subject_id = ? AND q.status = 'published'
           LIMIT ?`,
        )
        .all(String(game.subject_id), Number(game.max_questions) || 6) as Array<Record<string, unknown>>;
    }

    res.json({
      game: mapGameRow(game),
      questions: questionRows.map(mapQuestionRow),
    });
  });

  app.get('/api/play/quick-mode/:mode', (req: Request, res: Response) => {
    const mode = String(req.params.mode);
    const subjectId = req.query.subjectId ? String(req.query.subjectId) : null;
    const grade = req.query.grade ? Number(req.query.grade) : null;

    let sql = `SELECT q.*, s.name as subject_name FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE q.status = 'published' AND q.is_public = 1`;
    const params: Array<string | number> = [];

    if (mode === 'picture') {
      sql += ` AND q.image_key IS NOT NULL`;
    } else if (mode === 'phrase') {
      sql += ` AND q.hidden_answer LIKE '% %'`;
    } else if (mode === 'english_vocab') {
      sql += ` AND q.subject_id = 'sub-english'`;
    } else if (mode !== 'classic' && mode !== 'daily_challenge' && mode !== 'team_battle') {
      sql += ` AND q.game_mode = ?`;
      params.push(mode);
    }

    if (subjectId) {
      sql += ` AND q.subject_id = ?`;
      params.push(subjectId);
    }
    if (grade && grade >= 1 && grade <= 6) {
      sql += ` AND q.grade_level = ?`;
      params.push(grade);
    }

    sql += ` ORDER BY RANDOM() LIMIT 8`;
    let rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    if (rows.length === 0) {
      rows = db
        .prepare(
          `SELECT q.*, s.name as subject_name FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE q.status = 'published' ORDER BY RANDOM() LIMIT 6`,
        )
        .all() as Array<Record<string, unknown>>;
    }

    res.json({
      questions: rows.map(mapQuestionRow),
    });
  });

  // Server-authoritative run score verification & persistence
  app.post('/api/play/submit-run', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const { gameId, subjectId, outcomes } = req.body ?? {};
    if (!Array.isArray(outcomes) || outcomes.length === 0) {
      res.status(400).json({ error: 'Data hasil permainan tidak valid.' });
      return;
    }

    const game = gameId
      ? (db.prepare('SELECT * FROM games WHERE id = ?').get(String(gameId)) as Record<string, unknown> | undefined)
      : undefined;

    let rules = {
      correctLetterPoints: 10,
      completeWordBonus: 50,
      completePhraseBonus: 100,
      noMistakeBonus: 30,
      timeBonusPerSecond: 1,
    };
    if (game?.scoring_rules) {
      try {
        rules = JSON.parse(String(game.scoring_rules));
      } catch {
        // default
      }
    }

    let verifiedTotalScore = 0;
    let verifiedCorrectCount = 0;
    let quickSolveAchieved = false;
    let perfectSolveAchieved = false;

    const sessionId = crypto.randomUUID();
    const resolvedGameId = game ? String(game.id) : 'game-bindo-idiom';
    const resolvedSubjectId = subjectId
      ? String(subjectId)
      : game
        ? String(game.subject_id)
        : 'sub-bindo';

    const playerId = crypto.randomUUID();
    if (req.user) {
      db.prepare(
        `INSERT INTO game_sessions (id, game_id, session_type, status, started_at, ended_at)
         VALUES (?, ?, 'solo', 'ended', datetime('now'), datetime('now'))`,
      ).run(sessionId, resolvedGameId);
      db.prepare(
        `INSERT INTO session_players (id, session_id, user_id, display_name) VALUES (?, ?, ?, ?)`,
      ).run(playerId, sessionId, req.user.userId, req.user.displayName);
    }

    for (const item of outcomes as Array<{
      questionId: string;
      solved: boolean;
      wrongLetters?: string[];
      correctLetters?: string[];
      timeRemaining?: number;
    }>) {
      const q = db.prepare('SELECT * FROM questions WHERE id = ?').get(String(item.questionId)) as
        | Record<string, unknown>
        | undefined;
      if (!q) continue;

      const answer = String(q.hidden_answer).toUpperCase().replace(/\s+/g, ' ').trim();
      const uniqueLetters = new Set(answer.replace(/[^A-Z]/g, '').split(''));
      const submittedCorrect = new Set((item.correctLetters ?? []).map((l) => String(l).toUpperCase()));
      const submittedWrong = (item.wrongLetters ?? []).map((l) => String(l).toUpperCase()).filter((l) => /^[A-Z]$/.test(l));

      // Verify on server whether all letters were actually guessed
      const allLettersPresent =
        item.solved === true &&
        uniqueLetters.size > 0 &&
        Array.from(uniqueLetters).every((l) => submittedCorrect.has(l));

      let questionPoints = 0;
      for (const ch of answer) {
        if (submittedCorrect.has(ch)) {
          questionPoints += rules.correctLetterPoints;
        }
      }

      if (allLettersPresent) {
        verifiedCorrectCount += 1;
        const isPhrase = answer.includes(' ');
        questionPoints += isPhrase ? rules.completePhraseBonus : rules.completeWordBonus;
        if (submittedWrong.length === 0) {
          questionPoints += rules.noMistakeBonus;
          perfectSolveAchieved = true;
        }
        const tLeft = Math.max(0, Math.min(Number(q.time_limit_seconds) || 60, Number(item.timeRemaining) || 0));
        if (tLeft >= 30) quickSolveAchieved = true;
        questionPoints += Math.floor(tLeft * rules.timeBonusPerSecond);
      }

      verifiedTotalScore += questionPoints;

      if (req.user) {
        db.prepare(
          `INSERT INTO game_answers (id, session_id, player_id, question_id, solved, attempts_used, wrong_letters, points_awarded)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          crypto.randomUUID(),
          sessionId,
          playerId,
          String(q.id),
          allLettersPresent ? 1 : 0,
          submittedWrong.length,
          JSON.stringify(submittedWrong),
          questionPoints,
        );
      }
    }

    const totalQ = Math.max(1, outcomes.length);
    const accuracy = Math.round((verifiedCorrectCount / totalQ) * 100);
    const newlyUnlocked: string[] = [];

    if (req.user) {
      db.prepare(
        `INSERT INTO student_scores (id, student_id, game_id, subject_id, score, accuracy, questions_total, questions_correct)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        req.user.userId,
        resolvedGameId,
        resolvedSubjectId,
        verifiedTotalScore,
        accuracy,
        totalQ,
        verifiedCorrectCount,
      );

      db.prepare(`UPDATE session_players SET score = ?, correct_count = ? WHERE id = ?`).run(
        verifiedTotalScore,
        verifiedCorrectCount,
        playerId,
      );

      // Evaluate achievements
      const agg = db
        .prepare(
          `SELECT SUM(score) as total_score, SUM(questions_correct) as total_correct, AVG(accuracy) as avg_acc
           FROM student_scores WHERE student_id = ?`,
        )
        .get(req.user.userId) as { total_score: number; total_correct: number; avg_acc: number };

      const unlock = (achId: string) => {
        const resInsert = db
          .prepare('INSERT OR IGNORE INTO student_achievements (id, student_id, achievement_id) VALUES (?, ?, ?)')
          .run(crypto.randomUUID(), req.user!.userId, achId);
        if (resInsert.changes > 0) {
          const ach = db.prepare('SELECT name FROM achievements WHERE id = ?').get(achId) as { name: string } | undefined;
          if (ach) newlyUnlocked.push(ach.name);
        }
      };

      unlock('ach-1');
      if ((agg?.total_correct ?? 0) >= 15) unlock('ach-2');
      if (quickSolveAchieved) unlock('ach-3');
      if (perfectSolveAchieved) unlock('ach-4');
      if ((agg?.total_score ?? 0) >= 500) unlock('ach-5');
      if ((agg?.avg_acc ?? 0) >= 85) unlock('ach-6');
    }

    res.json({
      verifiedScore: verifiedTotalScore,
      accuracy,
      questionsCorrect: verifiedCorrectCount,
      questionsTotal: totalQ,
      newlyUnlocked,
    });
  });

  // ==================== STUDENT DASHBOARD ====================
  app.get('/api/student/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.userId;

    const classes = db
      .prepare(
        `SELECT c.*, p.full_name as teacher_name
         FROM class_members cm
         JOIN classes c ON c.id = cm.class_id
         JOIN profiles p ON p.id = c.teacher_id
         WHERE cm.student_id = ?`,
      )
      .all(userId);

    const assignments = db
      .prepare(
        `SELECT a.*, g.title as game_title, g.description as game_description, g.environment, g.game_mode, c.name as class_name, s.name as subject_name
         FROM assignments a
         JOIN class_members cm ON cm.class_id = a.class_id
         JOIN games g ON g.id = a.game_id
         JOIN classes c ON c.id = a.class_id
         JOIN subjects s ON s.id = g.subject_id
         WHERE cm.student_id = ? AND a.status = 'active'
         ORDER BY a.created_at DESC`,
      )
      .all(userId);

    const history = db
      .prepare(
        `SELECT ss.*, g.title as game_title, s.name as subject_name
         FROM student_scores ss
         JOIN games g ON g.id = ss.game_id
         JOIN subjects s ON s.id = ss.subject_id
         WHERE ss.student_id = ?
         ORDER BY ss.completed_at DESC
         LIMIT 25`,
      )
      .all(userId);

    const subjectProgress = db
      .prepare(
        `SELECT s.id as subject_id, s.name as subject_name, s.color_hex,
                COUNT(ss.id) as games_played,
                COALESCE(SUM(ss.score), 0) as total_points,
                COALESCE(ROUND(AVG(ss.accuracy)), 0) as avg_accuracy
         FROM subjects s
         LEFT JOIN student_scores ss ON ss.subject_id = s.id AND ss.student_id = ?
         WHERE s.is_active = 1
         GROUP BY s.id`,
      )
      .all(userId);

    const achievements = db
      .prepare(
        `SELECT a.*, sa.unlocked_at
         FROM achievements a
         LEFT JOIN student_achievements sa ON sa.achievement_id = a.id AND sa.student_id = ?`,
      )
      .all(userId);

    const availableGames = db
      .prepare(
        `SELECT g.*, s.name as subject_name, p.full_name as creator_name
         FROM games g
         JOIN subjects s ON s.id = g.subject_id
         JOIN profiles p ON p.id = g.creator_id
         WHERE g.status = 'published'
         ORDER BY g.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      classes,
      assignments,
      history,
      subjectProgress,
      achievements: achievements.map((a: Record<string, unknown>) => ({
        id: String(a.id),
        code: String(a.code),
        name: String(a.name),
        description: String(a.description),
        iconKey: String(a.icon_key),
        tier: a.tier,
        unlocked: Boolean(a.unlocked_at),
        unlockedAt: a.unlocked_at ? String(a.unlocked_at) : undefined,
      })),
      availableGames: availableGames.map(mapGameRow),
    });
  });

  app.post('/api/student/join-class', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { classCode } = req.body ?? {};
    if (!classCode) {
      res.status(400).json({ error: 'Kode kelas wajib diisi.' });
      return;
    }
    const cls = db
      .prepare('SELECT * FROM classes WHERE upper(class_code) = upper(?)')
      .get(String(classCode).trim()) as Record<string, unknown> | undefined;
    if (!cls) {
      res.status(404).json({ error: 'Kode kelas tidak ditemukan.' });
      return;
    }
    db.prepare('INSERT OR IGNORE INTO class_members (id, class_id, student_id) VALUES (?, ?, ?)').run(
      crypto.randomUUID(),
      String(cls.id),
      req.user!.userId,
    );
    res.json({ ok: true, className: String(cls.name) });
  });

  // ==================== TEACHER: CLASSES & STUDENTS ====================
  app.get(
    '/api/classes',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const isAdmin = req.user!.role === 'super_admin';
      const rows = isAdmin
        ? db
            .prepare(
              `SELECT c.*, (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = c.id) as member_count
               FROM classes c ORDER BY c.created_at DESC`,
            )
            .all()
        : db
            .prepare(
              `SELECT c.*, (SELECT COUNT(*) FROM class_members cm WHERE cm.class_id = c.id) as member_count
               FROM classes c WHERE c.teacher_id = ? ORDER BY c.created_at DESC`,
            )
            .all(req.user!.userId);

      res.json({
        classes: rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          name: String(r.name),
          gradeLevel: Number(r.grade_level),
          classCode: String(r.class_code),
          teacherId: String(r.teacher_id),
          description: String(r.description ?? ''),
          memberCount: Number(r.member_count ?? 0),
          createdAt: String(r.created_at),
        })),
      });
    },
  );

  app.post(
    '/api/classes',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { name, gradeLevel, description } = req.body ?? {};
      if (!name || String(name).trim().length < 2) {
        res.status(400).json({ error: 'Nama kelas wajib diisi (minimal 2 karakter).' });
        return;
      }
      const grade = Math.min(6, Math.max(1, Number(gradeLevel) || 4));
      const id = `cls-${crypto.randomUUID().slice(0, 8)}`;
      const code = `K${grade}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      db.prepare(
        `INSERT INTO classes (id, name, grade_level, class_code, teacher_id, description)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(id, String(name).trim(), grade, code, req.user!.userId, String(description ?? '').trim());

      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'CREATE_CLASS',
        'class',
        id,
        `Membuat kelas ${name} (Kelas ${grade}).`,
      );

      res.status(201).json({
        classroom: {
          id,
          name: String(name).trim(),
          gradeLevel: grade,
          classCode: code,
          teacherId: req.user!.userId,
          description: String(description ?? '').trim(),
          memberCount: 0,
          createdAt: new Date().toISOString(),
        },
      });
    },
  );

  app.patch(
    '/api/classes/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(req.params.id) as
        | { id: string; teacher_id: string }
        | undefined;
      if (!cls) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      if (cls.teacher_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda tidak berhak mengubah kelas ini.' });
        return;
      }
      const { name, gradeLevel, description } = req.body ?? {};
      db.prepare('UPDATE classes SET name = ?, grade_level = ?, description = ? WHERE id = ?').run(
        String(name).trim(),
        Math.min(6, Math.max(1, Number(gradeLevel) || 4)),
        String(description ?? '').trim(),
        req.params.id,
      );
      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/classes/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(req.params.id) as
        | { id: string; teacher_id: string; name: string }
        | undefined;
      if (!cls) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      if (cls.teacher_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda tidak berhak menghapus kelas ini.' });
        return;
      }
      db.prepare('DELETE FROM classes WHERE id = ?').run(req.params.id);
      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'DELETE_CLASS',
        'class',
        cls.id,
        `Menghapus kelas ${cls.name}.`,
      );
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/teacher/students',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const isAdmin = req.user!.role === 'super_admin';
      const rows = db
        .prepare(
          `SELECT
             p.id, p.full_name, p.display_name, p.email, COALESCE(p.student_id_code, '-') as student_id_code,
             COALESCE(p.grade_level, c.grade_level, 4) as grade_level,
             COALESCE(p.school_name, 'SD Negeri Harapan Bangsa') as school_name,
             c.id as class_id, COALESCE(c.name, 'Belum Masuk Kelas') as class_name,
             COUNT(DISTINCT ss.id) as games_played,
             COALESCE(SUM(ss.score), 0) as total_points,
             COALESCE(ROUND(AVG(ss.accuracy)), 0) as average_accuracy,
             (SELECT COUNT(*) FROM student_achievements sa WHERE sa.student_id = p.id) as badges_count
           FROM profiles p
           LEFT JOIN class_members cm ON cm.student_id = p.id
           LEFT JOIN classes c ON c.id = cm.class_id
           LEFT JOIN student_scores ss ON ss.student_id = p.id
           WHERE p.role = 'student'
           ${isAdmin ? '' : 'AND (c.teacher_id = ? OR c.id IS NULL)'}
           GROUP BY p.id, c.id
           ORDER BY total_points DESC`,
        )
        .all(...(isAdmin ? [] : [req.user!.userId])) as Array<Record<string, unknown>>;

      res.json({
        students: rows.map((r) => ({
          id: String(r.id),
          fullName: String(r.full_name),
          displayName: String(r.display_name),
          email: sanitizePublicEmail(r.email) || '-',
          studentIdCode: String(r.student_id_code),
          classId: r.class_id ? String(r.class_id) : null,
          className: String(r.class_name),
          gradeLevel: Number(r.grade_level),
          schoolName: String(r.school_name),
          gamesPlayed: Number(r.games_played),
          totalPoints: Number(r.total_points),
          averageAccuracy: Number(r.average_accuracy),
          badgesCount: Number(r.badges_count),
        })),
      });
    },
  );

  app.post(
    '/api/classes/:id/students',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(req.params.id) as
        | { id: string; teacher_id: string; grade_level: number }
        | undefined;
      if (!cls) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      if (cls.teacher_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas ini.' });
        return;
      }

      const { fullName, displayName, email, studentIdCode, schoolName } = req.body ?? {};
      const cleanFull = cleanDisplayText(fullName);
      const cleanSchool = cleanDisplayText(schoolName) || 'SD Negeri Harapan Bangsa';
      const cleanEmail = email ? String(email).trim() : '';
      if (!cleanFull || cleanFull.length < 2) {
        res.status(400).json({ error: 'Nama lengkap siswa wajib diisi (minimal 2 huruf).' });
        return;
      }

      const normName = normalizeStudentName(cleanFull);
      const normSchool = normalizeSchoolName(cleanSchool);

      let student: { id: string } | undefined;
      if (cleanEmail) {
        student = db
          .prepare('SELECT id FROM profiles WHERE lower(email) = lower(?)')
          .get(cleanEmail) as { id: string } | undefined;
      } else {
        student = db
          .prepare(
            `SELECT id FROM profiles
             WHERE role = 'student' AND grade_level = ? AND normalized_name = ? AND normalized_school = ?
             LIMIT 1`,
          )
          .get(cls.grade_level, normName, normSchool) as { id: string } | undefined;
      }

      if (!student) {
        const sid = `usr-${crypto.randomUUID().slice(0, 8)}`;
        const cleanDisplay = cleanDisplayText(displayName || cleanFull.split(' ')[0]);
        const nis = studentIdCode
          ? String(studentIdCode).trim()
          : `NIS-${cls.grade_level}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const storedEmail = cleanEmail || `student+${sid}@no-email.eduzone.local`;
        db.prepare(
          `INSERT INTO profiles (id, email, password_hash, full_name, display_name, role, student_id_code, grade_level, school_name, normalized_name, normalized_school)
           VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?, ?, ?)`,
        ).run(
          sid,
          storedEmail,
          '!passwordless-student!',
          cleanFull,
          cleanDisplay,
          nis,
          cls.grade_level,
          cleanSchool,
          normName,
          normSchool,
        );
        student = { id: sid };
      }

      db.prepare('INSERT OR IGNORE INTO class_members (id, class_id, student_id) VALUES (?, ?, ?)').run(
        crypto.randomUUID(),
        cls.id,
        student.id,
      );

      res.status(201).json({ ok: true, studentId: student.id });
    },
  );

  app.post(
    '/api/classes/:id/students/bulk',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(req.params.id) as
        | { id: string; teacher_id: string; grade_level: number }
        | undefined;
      if (!cls) {
        res.status(404).json({ error: 'Kelas tidak ditemukan.' });
        return;
      }
      if (cls.teacher_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Tidak memiliki akses ke kelas ini.' });
        return;
      }

      const { rows } = req.body ?? {};
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'Daftar siswa kosong.' });
        return;
      }

      let added = 0;
      for (const row of rows as Array<{
        fullName?: string;
        displayName?: string;
        email?: string;
        studentIdCode?: string;
        schoolName?: string;
      }>) {
        const cleanFull = cleanDisplayText(row.fullName);
        if (!cleanFull || cleanFull.length < 2) continue;

        const cleanEmail = row.email ? String(row.email).trim() : '';
        const cleanSchool = cleanDisplayText(row.schoolName) || 'SD Negeri Harapan Bangsa';
        const normName = normalizeStudentName(cleanFull);
        const normSchool = normalizeSchoolName(cleanSchool);

        let existing: { id: string } | undefined;
        if (cleanEmail) {
          existing = db
            .prepare('SELECT id FROM profiles WHERE lower(email) = lower(?)')
            .get(cleanEmail) as { id: string } | undefined;
        } else {
          existing = db
            .prepare(
              `SELECT id FROM profiles
               WHERE role = 'student' AND grade_level = ? AND normalized_name = ? AND normalized_school = ?
               LIMIT 1`,
            )
            .get(cls.grade_level, normName, normSchool) as { id: string } | undefined;
        }

        if (!existing) {
          const sid = `usr-${crypto.randomUUID().slice(0, 8)}`;
          const cleanDisplay = cleanDisplayText(row.displayName || cleanFull.split(' ')[0]);
          const nis =
            row.studentIdCode ||
            `NIS-${cls.grade_level}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          db.prepare(
            `INSERT INTO profiles (id, email, password_hash, full_name, display_name, role, student_id_code, grade_level, school_name, normalized_name, normalized_school)
             VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?, ?, ?)`,
          ).run(
            sid,
            cleanEmail || `student+${sid}@no-email.eduzone.local`,
            '!passwordless-student!',
            cleanFull,
            cleanDisplay,
            nis,
            cls.grade_level,
            cleanSchool,
            normName,
            normSchool,
          );
          existing = { id: sid };
        }
        db.prepare('INSERT OR IGNORE INTO class_members (id, class_id, student_id) VALUES (?, ?, ?)').run(
          crypto.randomUUID(),
          cls.id,
          existing.id,
        );
        added++;
      }

      res.status(201).json({ ok: true, added });
    },
  );

  app.delete(
    '/api/classes/:id/students/:studentId',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      db.prepare('DELETE FROM class_members WHERE class_id = ? AND student_id = ?').run(
        req.params.id,
        req.params.studentId,
      );
      res.json({ ok: true });
    },
  );

  // ==================== QUESTION STUDIO & QUESTION BANK ====================
  app.get(
    '/api/questions',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const subjectId = req.query.subjectId ? String(req.query.subjectId) : '';
      const gradeLevel = req.query.gradeLevel ? Number(req.query.gradeLevel) : 0;
      const difficulty = req.query.difficulty ? String(req.query.difficulty) : '';
      const status = req.query.status ? String(req.query.status) : '';
      const search = req.query.search ? String(req.query.search).trim() : '';

      let sql = `
        SELECT q.*, s.name as subject_name, p.full_name as creator_name
        FROM questions q
        JOIN subjects s ON s.id = q.subject_id
        JOIN profiles p ON p.id = q.creator_id
        WHERE (q.is_public = 1 OR q.creator_id = ? OR ? = 'super_admin')
      `;
      const params: Array<string | number> = [req.user!.userId, req.user!.role];

      if (subjectId) {
        sql += ` AND q.subject_id = ?`;
        params.push(subjectId);
      }
      if (gradeLevel >= 1 && gradeLevel <= 6) {
        sql += ` AND q.grade_level = ?`;
        params.push(gradeLevel);
      }
      if (difficulty) {
        sql += ` AND q.difficulty = ?`;
        params.push(difficulty);
      }
      if (status) {
        sql += ` AND q.status = ?`;
        params.push(status);
      }
      if (search) {
        sql += ` AND (lower(q.title) LIKE lower(?) OR lower(q.hidden_answer) LIKE lower(?) OR lower(q.clue) LIKE lower(?) OR lower(q.category) LIKE lower(?))`;
        const term = `%${search}%`;
        params.push(term, term, term, term);
      }

      sql += ` ORDER BY q.created_at DESC`;
      const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
      res.json({ questions: rows.map(mapQuestionRow) });
    },
  );

  app.post(
    '/api/questions',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body ?? {};
      const cleanAnswer = String(body.hiddenAnswer ?? '')
        .toUpperCase()
        .replace(/[^A-Z\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanAnswer || cleanAnswer.length < 2) {
        res.status(400).json({ error: 'Jawaban tersembunyi wajib diisi (huruf A-Z).' });
        return;
      }
      if (!body.clue || String(body.clue).trim().length < 4) {
        res.status(400).json({ error: 'Petunjuk soal wajib diisi minimal 4 karakter.' });
        return;
      }

      const id = `q-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO questions (
          id, bank_id, title, hidden_answer, category, subject_id, grade_level, difficulty,
          clue, explanation, image_key, image_url, audio_text, learning_objective, points,
          time_limit_seconds, allowed_attempts, game_mode, creator_id, is_public, status
        ) VALUES (?, 'bank-nasional', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        String(body.title || cleanAnswer).trim(),
        cleanAnswer,
        String(body.category || 'Kosakata').trim(),
        String(body.subjectId || 'sub-bindo'),
        Math.min(6, Math.max(1, Number(body.gradeLevel) || 4)),
        ['mudah', 'sedang', 'sulit'].includes(body.difficulty) ? body.difficulty : 'sedang',
        String(body.clue).trim(),
        String(body.explanation || `Jawaban yang benar adalah ${cleanAnswer}.`).trim(),
        body.imageKey ? String(body.imageKey) : null,
        body.imageUrl ? String(body.imageUrl) : null,
        body.audioText ? String(body.audioText) : null,
        String(body.learningObjective || '').trim(),
        Math.max(10, Number(body.points) || 100),
        Math.max(15, Number(body.timeLimitSeconds) || 60),
        Math.min(10, Math.max(1, Number(body.allowedAttempts) || 4)),
        String(body.gameMode || (cleanAnswer.includes(' ') ? 'phrase' : 'classic')),
        req.user!.userId,
        body.isPublic === false ? 0 : 1,
        body.status === 'draft' ? 'draft' : 'published',
      );

      const created = db
        .prepare(
          `SELECT q.*, s.name as subject_name, p.full_name as creator_name
           FROM questions q JOIN subjects s ON s.id = q.subject_id JOIN profiles p ON p.id = q.creator_id WHERE q.id = ?`,
        )
        .get(id) as Record<string, unknown>;

      res.status(201).json({ question: mapQuestionRow(created) });
    },
  );

  app.post(
    '/api/questions/bulk',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { subjectId, questions } = req.body ?? {};
      if (!Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({ error: 'Daftar soal tidak boleh kosong.' });
        return;
      }

      const insert = db.prepare(
        `INSERT INTO questions (
          id, bank_id, title, hidden_answer, category, subject_id, grade_level, difficulty,
          clue, explanation, learning_objective, points, time_limit_seconds, allowed_attempts,
          game_mode, creator_id, is_public, status
        ) VALUES (?, 'bank-nasional', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      let inserted = 0;
      db.exec('BEGIN');
      try {
        for (const item of questions as Array<Record<string, unknown>>) {
          const cleanAnswer = String(item.hiddenAnswer ?? '')
            .toUpperCase()
            .replace(/[^A-Z\s]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          const clue = String(item.clue ?? '').trim();
          if (!cleanAnswer || clue.length < 4) continue;

          insert.run(
            `q-${crypto.randomUUID().slice(0, 8)}`,
            String(item.title || cleanAnswer).trim(),
            cleanAnswer,
            String(item.category || 'Umum').trim(),
            String(item.subjectId || subjectId || 'sub-bindo'),
            Math.min(6, Math.max(1, Number(item.gradeLevel) || 4)),
            ['mudah', 'sedang', 'sulit'].includes(String(item.difficulty)) ? String(item.difficulty) : 'sedang',
            clue,
            String(item.explanation || `Jawaban yang benar adalah ${cleanAnswer}.`).trim(),
            String(item.learningObjective || '').trim(),
            100,
            60,
            4,
            String(item.gameMode || (cleanAnswer.includes(' ') ? 'phrase' : 'classic')),
            req.user!.userId,
            1,
            'published',
          );
          inserted++;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.status(201).json({ ok: true, inserted });
    },
  );

  app.patch(
    '/api/questions/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id) as
        | { id: string; creator_id: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Soal tidak ditemukan.' });
        return;
      }
      if (existing.creator_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda hanya dapat mengubah soal buatan sendiri.' });
        return;
      }

      const b = req.body ?? {};
      const cleanAnswer = String(b.hiddenAnswer ?? '')
        .toUpperCase()
        .replace(/[^A-Z\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      db.prepare(
        `UPDATE questions SET
          title = ?, hidden_answer = ?, category = ?, subject_id = ?, grade_level = ?,
          difficulty = ?, clue = ?, explanation = ?, learning_objective = ?,
          points = ?, time_limit_seconds = ?, allowed_attempts = ?, game_mode = ?,
          is_public = ?, status = ?
         WHERE id = ?`,
      ).run(
        String(b.title).trim(),
        cleanAnswer,
        String(b.category).trim(),
        String(b.subjectId),
        Math.min(6, Math.max(1, Number(b.gradeLevel) || 4)),
        b.difficulty,
        String(b.clue).trim(),
        String(b.explanation).trim(),
        String(b.learningObjective ?? '').trim(),
        Number(b.points) || 100,
        Number(b.timeLimitSeconds) || 60,
        Number(b.allowedAttempts) || 4,
        String(b.gameMode || 'classic'),
        b.isPublic === false ? 0 : 1,
        b.status === 'draft' ? 'draft' : 'published',
        req.params.id,
      );

      res.json({ ok: true });
    },
  );

  app.delete(
    '/api/questions/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.id) as
        | { id: string; creator_id: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Soal tidak ditemukan.' });
        return;
      }
      if (existing.creator_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda tidak berhak menghapus soal ini.' });
        return;
      }
      db.prepare('DELETE FROM questions WHERE id = ?').run(req.params.id);
      res.json({ ok: true });
    },
  );

  // ==================== AI QUESTION GENERATOR ====================
  app.post(
    '/api/ai/generate-questions',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      const settings = db.prepare('SELECT ai_enabled FROM app_settings WHERE id = 1').get() as {
        ai_enabled: number;
      };
      if (!settings?.ai_enabled) {
        res.status(403).json({ error: 'Fitur Generator Soal AI sedang dinonaktifkan oleh Super Admin.' });
        return;
      }

      try {
        const { subjectId, gradeLevel, topic, count, difficulty, learningObjective, language } = req.body ?? {};
        if (!topic || String(topic).trim().length < 2) {
          res.status(400).json({ error: 'Topik pembelajaran wajib diisi.' });
          return;
        }
        const subject = db
          .prepare('SELECT name FROM subjects WHERE id = ?')
          .get(String(subjectId || 'sub-bindo')) as { name: string } | undefined;

        const generated = await generateEducationalQuestionsWithGemini({
          subjectName: subject?.name ?? 'Bahasa Indonesia',
          gradeLevel: Number(gradeLevel) || 4,
          topic: String(topic).trim(),
          count: Number(count) || 3,
          difficulty: difficulty || 'sedang',
          learningObjective: String(learningObjective ?? '').trim(),
          language: language === 'en' ? 'en' : 'id',
        });

        writeAuditLog(
          req.user!.userId,
          req.user!.displayName,
          req.user!.role,
          'AI_GENERATE_QUESTIONS',
          'questions',
          String(subjectId || 'sub-bindo'),
          `Menghasilkan ${generated.length} draf soal AI topik "${topic}".`,
        );

        res.json({ drafts: generated });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.';
        res.status(502).json({ error: message });
      }
    },
  );

  // ==================== GAMES & ASSIGNMENTS ====================
  app.get(
    '/api/games',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const isAdmin = req.user!.role === 'super_admin';
      const rows = isAdmin
        ? db
            .prepare(
              `SELECT g.*, s.name as subject_name, p.full_name as creator_name
               FROM games g JOIN subjects s ON s.id = g.subject_id JOIN profiles p ON p.id = g.creator_id
               ORDER BY g.created_at DESC`,
            )
            .all()
        : db
            .prepare(
              `SELECT g.*, s.name as subject_name, p.full_name as creator_name
               FROM games g JOIN subjects s ON s.id = g.subject_id JOIN profiles p ON p.id = g.creator_id
               WHERE g.creator_id = ? OR g.visibility = 'public'
               ORDER BY g.created_at DESC`,
            )
            .all(req.user!.userId);

      res.json({ games: (rows as Array<Record<string, unknown>>).map(mapGameRow) });
    },
  );

  app.post(
    '/api/games',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const b = req.body ?? {};
      if (!b.title || String(b.title).trim().length < 3) {
        res.status(400).json({ error: 'Judul permainan minimal 3 karakter.' });
        return;
      }

      const id = `game-${crypto.randomUUID().slice(0, 8)}`;
      const scoringRules = JSON.stringify(
        b.scoringRules ?? {
          correctLetterPoints: 10,
          completeWordBonus: 50,
          completePhraseBonus: 100,
          noMistakeBonus: 30,
          timeBonusPerSecond: 1,
        },
      );

      db.prepare(
        `INSERT INTO games (
          id, title, description, creator_id, subject_id, grade_level, game_mode, environment,
          difficulty, max_questions, time_limit_seconds, allowed_attempts, allow_hints, allow_skip,
          sound_enabled, music_enabled, language, visibility, status, scoring_rules, scheduled_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        String(b.title).trim(),
        String(b.description ?? '').trim(),
        req.user!.userId,
        String(b.subjectId || 'sub-bindo'),
        Math.min(6, Math.max(1, Number(b.gradeLevel) || 4)),
        String(b.gameMode || 'classic'),
        String(b.environment || 'komodo_island'),
        String(b.difficulty || 'sedang'),
        Math.max(1, Number(b.maxQuestions) || 6),
        Math.max(15, Number(b.timeLimitSeconds) || 60),
        Math.min(10, Math.max(1, Number(b.allowedAttempts) || 4)),
        b.allowHints === false ? 0 : 1,
        b.allowSkip === false ? 0 : 1,
        b.soundEnabled === false ? 0 : 1,
        b.musicEnabled ? 1 : 0,
        b.language === 'en' ? 'en' : 'id',
        ['public', 'class_only', 'private'].includes(b.visibility) ? b.visibility : 'public',
        b.status === 'draft' ? 'draft' : 'published',
        scoringRules,
        b.scheduledAt ? String(b.scheduledAt) : null,
      );

      const qIds: string[] = Array.isArray(b.questionIds) ? b.questionIds : [];
      const insertGQ = db.prepare(
        'INSERT OR IGNORE INTO game_questions (id, game_id, question_id, sort_order) VALUES (?, ?, ?, ?)',
      );
      qIds.forEach((qid, idx) => {
        insertGQ.run(crypto.randomUUID(), id, String(qid), idx);
      });

      const created = db
        .prepare(
          `SELECT g.*, s.name as subject_name, p.full_name as creator_name
           FROM games g JOIN subjects s ON s.id = g.subject_id JOIN profiles p ON p.id = g.creator_id WHERE g.id = ?`,
        )
        .get(id) as Record<string, unknown>;

      res.status(201).json({ game: mapGameRow(created) });
    },
  );

  app.patch(
    '/api/games/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id) as
        | { id: string; creator_id: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Permainan tidak ditemukan.' });
        return;
      }
      if (existing.creator_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda tidak berhak mengubah permainan ini.' });
        return;
      }

      const b = req.body ?? {};
      db.prepare(
        `UPDATE games SET
          title = ?, description = ?, subject_id = ?, grade_level = ?, game_mode = ?,
          environment = ?, difficulty = ?, time_limit_seconds = ?, allowed_attempts = ?,
          allow_hints = ?, allow_skip = ?, visibility = ?, status = ?
         WHERE id = ?`,
      ).run(
        String(b.title).trim(),
        String(b.description ?? '').trim(),
        String(b.subjectId),
        Math.min(6, Math.max(1, Number(b.gradeLevel) || 4)),
        String(b.gameMode),
        String(b.environment),
        String(b.difficulty),
        Number(b.timeLimitSeconds) || 60,
        Number(b.allowedAttempts) || 4,
        b.allowHints === false ? 0 : 1,
        b.allowSkip === false ? 0 : 1,
        b.visibility || 'public',
        b.status === 'draft' ? 'draft' : 'published',
        req.params.id,
      );

      if (Array.isArray(b.questionIds)) {
        db.prepare('DELETE FROM game_questions WHERE game_id = ?').run(req.params.id);
        const insertGQ = db.prepare(
          'INSERT OR IGNORE INTO game_questions (id, game_id, question_id, sort_order) VALUES (?, ?, ?, ?)',
        );
        (b.questionIds as string[]).forEach((qid, idx) => {
          insertGQ.run(crypto.randomUUID(), req.params.id, String(qid), idx);
        });
      }

      res.json({ ok: true });
    },
  );

  app.post(
    '/api/games/:id/duplicate',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const src = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id) as
        | Record<string, string | number | null>
        | undefined;
      if (!src) {
        res.status(404).json({ error: 'Permainan tidak ditemukan.' });
        return;
      }
      const newId = `game-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO games (
          id, title, description, creator_id, subject_id, grade_level, game_mode, environment,
          difficulty, max_questions, time_limit_seconds, allowed_attempts, allow_hints, allow_skip,
          sound_enabled, music_enabled, language, visibility, status, scoring_rules
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
      ).run(
        newId,
        `${src.title} (Salinan)`,
        src.description,
        req.user!.userId,
        src.subject_id,
        src.grade_level,
        src.game_mode,
        src.environment,
        src.difficulty,
        src.max_questions,
        src.time_limit_seconds,
        src.allowed_attempts,
        src.allow_hints,
        src.allow_skip,
        src.sound_enabled,
        src.music_enabled,
        src.language,
        src.visibility,
        src.scoring_rules,
      );

      const qRows = db
        .prepare('SELECT question_id, sort_order FROM game_questions WHERE game_id = ?')
        .all(req.params.id) as Array<{ question_id: string; sort_order: number }>;
      const insertGQ = db.prepare(
        'INSERT INTO game_questions (id, game_id, question_id, sort_order) VALUES (?, ?, ?, ?)',
      );
      qRows.forEach((qr) => insertGQ.run(crypto.randomUUID(), newId, qr.question_id, qr.sort_order));

      res.status(201).json({ ok: true, id: newId });
    },
  );

  app.delete(
    '/api/games/:id',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id) as
        | { id: string; creator_id: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Permainan tidak ditemukan.' });
        return;
      }
      if (existing.creator_id !== req.user!.userId && req.user!.role !== 'super_admin') {
        res.status(403).json({ error: 'Anda tidak berhak menghapus permainan ini.' });
        return;
      }
      db.prepare('DELETE FROM games WHERE id = ?').run(req.params.id);
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/assignments',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT a.*, g.title as game_title, c.name as class_name
           FROM assignments a
           JOIN games g ON g.id = a.game_id
           JOIN classes c ON c.id = a.class_id
           WHERE a.teacher_id = ? OR ? = 'super_admin'
           ORDER BY a.created_at DESC`,
        )
        .all(req.user!.userId, req.user!.role);
      res.json({ assignments: rows });
    },
  );

  app.post(
    '/api/assignments',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { gameId, classId, dueDate, maxAttempts } = req.body ?? {};
      if (!gameId || !classId) {
        res.status(400).json({ error: 'Pilih permainan dan kelas tujuan.' });
        return;
      }
      const id = `asg-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO assignments (id, game_id, class_id, teacher_id, due_date, max_attempts, status)
         VALUES (?, ?, ?, ?, ?, ?, 'active')`,
      ).run(id, String(gameId), String(classId), req.user!.userId, dueDate ? String(dueDate) : null, Number(maxAttempts) || 3);
      res.status(201).json({ ok: true, id });
    },
  );

  // ==================== LIVE CLASSROOM REST BOOTSTRAP ====================
  app.post(
    '/api/live/create',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { gameId } = req.body ?? {};
      if (!gameId) {
        res.status(400).json({ error: 'Pilih permainan untuk memulai sesi kelas langsung.' });
        return;
      }
      try {
        const state = createLiveRoom(String(gameId), req.user!.userId);
        writeAuditLog(
          req.user!.userId,
          req.user!.displayName,
          req.user!.role,
          'START_LIVE_CLASSROOM',
          'game_session',
          state.pin,
          `Memulai sesi langsung PIN ${state.pin} untuk game ${state.gameTitle}.`,
        );
        res.status(201).json({ state });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membuat sesi.' });
      }
    },
  );

  app.get('/api/live/:pin', (req: Request, res: Response) => {
    const state = getLiveRoomState(String(req.params.pin).trim());
    if (!state) {
      res.status(404).json({ error: 'PIN sesi kelas tidak ditemukan atau sudah berakhir.' });
      return;
    }
    res.json({ state });
  });

  // ==================== TEACHER ANALYTICS & REPORTS ====================
  app.get(
    '/api/reports/teacher',
    requireAuth,
    requireRole('teacher', 'super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const isAdmin = req.user!.role === 'super_admin';
      const totalClasses = (
        db
          .prepare(`SELECT COUNT(*) as c FROM classes ${isAdmin ? '' : 'WHERE teacher_id = ?'}`)
          .get(...(isAdmin ? [] : [req.user!.userId])) as { c: number }
      ).c;

      const totalStudents = (
        db.prepare(`SELECT COUNT(*) as c FROM profiles WHERE role = 'student'`).get() as { c: number }
      ).c;

      const totalGames = (
        db
          .prepare(`SELECT COUNT(*) as c FROM games ${isAdmin ? '' : 'WHERE creator_id = ?'}`)
          .get(...(isAdmin ? [] : [req.user!.userId])) as { c: number }
      ).c;

      const totalQuestions = (db.prepare('SELECT COUNT(*) as c FROM questions').get() as { c: number }).c;
      const activeSessions = (
        db.prepare(`SELECT COUNT(*) as c FROM game_sessions WHERE status IN ('lobby', 'active', 'paused')`).get() as {
          c: number;
        }
      ).c;
      const avgScoreRow = db
        .prepare('SELECT COALESCE(ROUND(AVG(score)), 0) as avg_score, COALESCE(ROUND(AVG(accuracy)), 0) as avg_acc FROM student_scores')
        .get() as { avg_score: number; avg_acc: number };

      const classPerformance = db
        .prepare(
          `SELECT c.id, c.name, c.grade_level,
                  COUNT(DISTINCT cm.student_id) as student_count,
                  COALESCE(ROUND(AVG(ss.score)), 0) as avg_score,
                  COALESCE(ROUND(AVG(ss.accuracy)), 0) as avg_accuracy
           FROM classes c
           LEFT JOIN class_members cm ON cm.class_id = c.id
           LEFT JOIN student_scores ss ON ss.student_id = cm.student_id
           GROUP BY c.id`,
        )
        .all();

      const questionAccuracy = db
        .prepare(
          `SELECT q.id, q.title, q.hidden_answer, s.name as subject_name,
                  COUNT(ga.id) as attempts,
                  COALESCE(SUM(ga.solved), 0) as solved_count,
                  CASE WHEN COUNT(ga.id) = 0 THEN 100 ELSE ROUND(AVG(ga.solved) * 100) END as accuracy_pct
           FROM questions q
           JOIN subjects s ON s.id = q.subject_id
           LEFT JOIN game_answers ga ON ga.question_id = q.id
           GROUP BY q.id
           ORDER BY attempts DESC, accuracy_pct ASC
           LIMIT 15`,
        )
        .all();

      // Compute most frequently missed letters from game_answers
      const wrongRows = db.prepare('SELECT wrong_letters FROM game_answers').all() as Array<{ wrong_letters: string }>;
      const letterCounts = new Map<string, number>();
      for (const r of wrongRows) {
        try {
          const arr = JSON.parse(r.wrong_letters) as string[];
          for (const l of arr) {
            letterCounts.set(l, (letterCounts.get(l) ?? 0) + 1);
          }
        } catch {
          // ignore
        }
      }
      const missedLetters = Array.from(letterCounts.entries())
        .map(([letter, count]) => ({ letter, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

      res.json({
        overview: {
          totalStudents,
          totalClasses,
          totalGames,
          totalQuestions,
          activeSessions,
          averageScore: avgScoreRow.avg_score,
          averageAccuracy: avgScoreRow.avg_acc,
        },
        classPerformance,
        questionAccuracy,
        missedLetters,
      });
    },
  );

  // ==================== SUPER ADMIN ====================
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole('super_admin'),
    (_req: AuthenticatedRequest, res: Response) => {
      const users = db
        .prepare(
          'SELECT id, email, full_name, display_name, role, student_id_code, grade_level, school_name, is_active, created_at FROM profiles ORDER BY created_at DESC',
        )
        .all();
      const subjects = db.prepare('SELECT * FROM subjects ORDER BY name ASC').all();
      const settings = db.prepare('SELECT * FROM app_settings WHERE id = 1').get();
      const auditLogs = db
        .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 40')
        .all();

      res.json({
        users: users.map((u: Record<string, unknown>) => ({
          id: String(u.id),
          email: sanitizePublicEmail(u.email) || '-',
          fullName: String(u.full_name),
          displayName: String(u.display_name),
          role: String(u.role),
          studentIdCode: u.student_id_code ? String(u.student_id_code) : undefined,
          gradeLevel: u.grade_level ? Number(u.grade_level) : undefined,
          schoolName: u.school_name ? String(u.school_name) : undefined,
          isActive: Boolean(u.is_active),
          createdAt: String(u.created_at),
        })),
        subjects: subjects.map((s: Record<string, unknown>) => ({
          id: String(s.id),
          code: String(s.code),
          name: String(s.name),
          description: String(s.description),
          colorHex: String(s.color_hex),
          isActive: Boolean(s.is_active),
        })),
        settings: settings
          ? {
              appName: String((settings as Record<string, unknown>).app_name),
              defaultAllowedAttempts: Number((settings as Record<string, unknown>).default_allowed_attempts),
              defaultTimeLimitSeconds: Number((settings as Record<string, unknown>).default_time_limit_seconds),
              aiEnabled: Boolean((settings as Record<string, unknown>).ai_enabled),
              allowPublicRegistration: Boolean((settings as Record<string, unknown>).allow_public_registration),
              maintenanceMode: Boolean((settings as Record<string, unknown>).maintenance_mode),
            }
          : null,
        auditLogs: auditLogs.map((l: Record<string, unknown>) => ({
          id: String(l.id),
          actorId: String(l.actor_id ?? ''),
          actorName: String(l.actor_name),
          actorRole: String(l.actor_role),
          action: String(l.action),
          entityType: String(l.entity_type),
          entityId: String(l.entity_id),
          details: String(l.details),
          createdAt: String(l.created_at),
        })),
      });
    },
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { email, password, fullName, displayName, role, gradeLevel, schoolName } = req.body ?? {};
      if (!email || !password || !fullName) {
        res.status(400).json({ error: 'Data akun belum lengkap.' });
        return;
      }
      const validRole: UserRole =
        role === 'super_admin' || role === 'teacher' ? role : 'student';
      const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const cleanFull = cleanDisplayText(fullName);
      const cleanDisplay = cleanDisplayText(displayName || cleanFull.split(' ')[0]);
      const cleanSchool =
        validRole === 'student' ? cleanDisplayText(schoolName) || 'SD Negeri Harapan Bangsa' : null;
      db.prepare(
        `INSERT INTO profiles (id, email, password_hash, full_name, display_name, role, grade_level, school_name, normalized_name, normalized_school)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        String(email).trim(),
        hashPassword(String(password)),
        cleanFull,
        cleanDisplay,
        validRole,
        validRole === 'student' ? Number(gradeLevel) || 4 : null,
        cleanSchool,
        validRole === 'student' ? normalizeStudentName(cleanFull) : null,
        validRole === 'student' && cleanSchool ? normalizeSchoolName(cleanSchool) : null,
      );
      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'ADMIN_CREATE_USER',
        'profile',
        id,
        `Membuat akun ${email} (${validRole}).`,
      );
      res.status(201).json({ ok: true, id });
    },
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { role, isActive } = req.body ?? {};
      db.prepare('UPDATE profiles SET role = ?, is_active = ? WHERE id = ?').run(
        role,
        isActive ? 1 : 0,
        req.params.id,
      );
      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'ADMIN_UPDATE_USER',
        'profile',
        req.params.id,
        `Memperbarui peran/status akun menjadi ${role} (aktif=${isActive}).`,
      );
      res.json({ ok: true });
    },
  );

  app.post(
    '/api/admin/subjects',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { code, name, description, colorHex } = req.body ?? {};
      if (!code || !name) {
        res.status(400).json({ error: 'Kode dan nama mata pelajaran wajib diisi.' });
        return;
      }
      const id = `sub-${crypto.randomUUID().slice(0, 6)}`;
      db.prepare(
        `INSERT INTO subjects (id, code, name, description, color_hex, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
      ).run(id, String(code).toUpperCase().trim(), String(name).trim(), String(description ?? '').trim(), String(colorHex || '#0D9488'));
      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'ADMIN_CREATE_SUBJECT',
        'subject',
        id,
        `Menambahkan mata pelajaran ${name}.`,
      );
      res.status(201).json({ ok: true, id });
    },
  );

  app.patch(
    '/api/admin/settings',
    requireAuth,
    requireRole('super_admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const b = req.body ?? {};
      db.prepare(
        `UPDATE app_settings SET
          app_name = ?, default_allowed_attempts = ?, default_time_limit_seconds = ?,
          ai_enabled = ?, allow_public_registration = ?, maintenance_mode = ?
         WHERE id = 1`,
      ).run(
        String(b.appName || 'EduZone Komodo Word Rescue'),
        Math.min(10, Math.max(1, Number(b.defaultAllowedAttempts) || 4)),
        Math.max(15, Number(b.defaultTimeLimitSeconds) || 60),
        b.aiEnabled ? 1 : 0,
        b.allowPublicRegistration ? 1 : 0,
        b.maintenanceMode ? 1 : 0,
      );
      writeAuditLog(
        req.user!.userId,
        req.user!.displayName,
        req.user!.role,
        'ADMIN_UPDATE_SETTINGS',
        'app_settings',
        '1',
        'Memperbarui pengaturan platform global.',
      );
      res.json({ ok: true });
    },
  );
}
