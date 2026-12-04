import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';
import { SEED_ACHIEVEMENTS, SEED_QUESTIONS, SEED_SUBJECTS } from './seedData.js';
import {
  cleanDisplayText,
  normalizeSchoolName,
  normalizeStudentName,
} from '../src/utils/studentIdentity.js';

function resolveDatabasePath(): string {
  const isServerless =
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  if (!isServerless) {
    const localDataDir = path.resolve(process.cwd(), 'data');
    try {
      if (!fs.existsSync(localDataDir)) {
        fs.mkdirSync(localDataDir, { recursive: true });
      }
      fs.accessSync(localDataDir, fs.constants.W_OK);
      return path.join(localDataDir, 'eduzone.db');
    } catch {
      // Fall back to OS tmpdir when working directory is read-only
    }
  }

  const tmpDir = path.join(os.tmpdir(), 'eduzone-data');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }
  return path.join(tmpDir, 'eduzone.db');
}

const dbPath = resolveDatabasePath();
export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');
try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  db.exec('PRAGMA journal_mode = DELETE;');
}

let databaseInitialized = false;

export function initDatabase() {
  if (databaseInitialized) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL REFERENCES roles(id),
      student_id_code TEXT,
      grade_level INTEGER,
      school_name TEXT,
      normalized_name TEXT,
      normalized_school TEXT,
      avatar_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS grade_levels (
      level INTEGER PRIMARY KEY,
      label TEXT NOT NULL,
      age_range TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      color_hex TEXT NOT NULL DEFAULT '#0D9488',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS topics (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      grade_level INTEGER NOT NULL REFERENCES grade_levels(level),
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      grade_level INTEGER NOT NULL REFERENCES grade_levels(level),
      class_code TEXT NOT NULL UNIQUE,
      teacher_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS class_members (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS question_banks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      is_shared INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      bank_id TEXT REFERENCES question_banks(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      hidden_answer TEXT NOT NULL,
      category TEXT NOT NULL,
      subject_id TEXT NOT NULL REFERENCES subjects(id),
      grade_level INTEGER NOT NULL,
      difficulty TEXT NOT NULL,
      clue TEXT NOT NULL,
      explanation TEXT NOT NULL,
      image_key TEXT,
      image_url TEXT,
      audio_text TEXT,
      learning_objective TEXT NOT NULL DEFAULT '',
      points INTEGER NOT NULL DEFAULT 100,
      time_limit_seconds INTEGER NOT NULL DEFAULT 60,
      allowed_attempts INTEGER NOT NULL DEFAULT 4,
      game_mode TEXT NOT NULL DEFAULT 'classic',
      creator_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      is_public INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      creator_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id),
      grade_level INTEGER NOT NULL,
      game_mode TEXT NOT NULL DEFAULT 'classic',
      environment TEXT NOT NULL DEFAULT 'komodo_island',
      difficulty TEXT NOT NULL DEFAULT 'sedang',
      max_questions INTEGER NOT NULL DEFAULT 10,
      time_limit_seconds INTEGER NOT NULL DEFAULT 60,
      allowed_attempts INTEGER NOT NULL DEFAULT 4,
      allow_hints INTEGER NOT NULL DEFAULT 1,
      allow_skip INTEGER NOT NULL DEFAULT 1,
      sound_enabled INTEGER NOT NULL DEFAULT 1,
      music_enabled INTEGER NOT NULL DEFAULT 0,
      language TEXT NOT NULL DEFAULT 'id',
      visibility TEXT NOT NULL DEFAULT 'public',
      status TEXT NOT NULL DEFAULT 'published',
      scoring_rules TEXT NOT NULL,
      scheduled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS game_questions (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(game_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS game_sessions (
      id TEXT PRIMARY KEY,
      pin TEXT UNIQUE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      host_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      session_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'lobby',
      current_question_index INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      ended_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS session_players (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      display_name TEXT NOT NULL,
      team_name TEXT,
      score INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS game_answers (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
      player_id TEXT NOT NULL REFERENCES session_players(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      solved INTEGER NOT NULL DEFAULT 0,
      attempts_used INTEGER NOT NULL DEFAULT 0,
      wrong_letters TEXT NOT NULL DEFAULT '[]',
      points_awarded INTEGER NOT NULL DEFAULT 0,
      answered_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_scores (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id),
      score INTEGER NOT NULL DEFAULT 0,
      accuracy INTEGER NOT NULL DEFAULT 0,
      questions_total INTEGER NOT NULL DEFAULT 0,
      questions_correct INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      icon_key TEXT NOT NULL,
      tier TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_achievements (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
      unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, achievement_id)
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      due_date TEXT,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY,
      app_name TEXT NOT NULL,
      default_allowed_attempts INTEGER NOT NULL,
      default_time_limit_seconds INTEGER NOT NULL,
      ai_enabled INTEGER NOT NULL,
      allow_public_registration INTEGER NOT NULL,
      maintenance_mode INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureProfileSchoolSchema();

  const existingRoleCount = db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number };
  if (existingRoleCount.c === 0) {
    seedInitialData();
    backfillStudentIdentityFields();
  }
  databaseInitialized = true;
}

function ensureProfileSchoolSchema() {
  const columns = db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
  const existingNames = new Set(columns.map((c) => c.name));

  if (!existingNames.has('school_name')) {
    db.exec('ALTER TABLE profiles ADD COLUMN school_name TEXT;');
  }
  if (!existingNames.has('normalized_name')) {
    db.exec('ALTER TABLE profiles ADD COLUMN normalized_name TEXT;');
  }
  if (!existingNames.has('normalized_school')) {
    db.exec('ALTER TABLE profiles ADD COLUMN normalized_school TEXT;');
  }

  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_profiles_student_identity ON profiles(role, grade_level, normalized_name, normalized_school);',
  );

  backfillStudentIdentityFields();
}

function backfillStudentIdentityFields() {
  const rows = db
    .prepare(
      `SELECT id, full_name, role, school_name, normalized_name, normalized_school
       FROM profiles
       WHERE role = 'student'
         AND (school_name IS NULL OR trim(school_name) = '' OR normalized_name IS NULL OR normalized_school IS NULL)`,
    )
    .all() as Array<{
    id: string;
    full_name: string;
    role: string;
    school_name: string | null;
    normalized_name: string | null;
    normalized_school: string | null;
  }>;

  if (rows.length === 0) return;

  const updateStmt = db.prepare(
    `UPDATE profiles
     SET school_name = ?, normalized_name = ?, normalized_school = ?
     WHERE id = ?`,
  );

  for (const row of rows) {
    const resolvedSchool = cleanDisplayText(row.school_name) || 'SD Negeri Harapan Bangsa';
    updateStmt.run(
      resolvedSchool,
      normalizeStudentName(row.full_name),
      normalizeSchoolName(resolvedSchool),
      row.id,
    );
  }
}

export function writeAuditLog(
  actorId: string | null,
  actorName: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string,
) {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), actorId, actorName, actorRole, action, entityType, entityId, details);
}

function seedInitialData() {
  db.exec('BEGIN');
  try {
    // Roles
    const insertRole = db.prepare('INSERT INTO roles (id, name, description) VALUES (?, ?, ?)');
    insertRole.run('super_admin', 'Super Admin', 'Kendali penuh platform EduZone');
    insertRole.run('teacher', 'Guru', 'Kelola kelas, bank soal, game, dan sesi kelas langsung');
    insertRole.run('student', 'Siswa', 'Mainkan game edukasi, kerjakan tugas, dan lihat capaian');

    // Grade Levels 1-6
    const insertGrade = db.prepare('INSERT INTO grade_levels (level, label, age_range) VALUES (?, ?, ?)');
    for (let g = 1; g <= 6; g++) {
      insertGrade.run(g, `Kelas ${g} SD`, `${6 + g}-${7 + g} tahun`);
    }

    // Subjects
    const insertSubject = db.prepare(
      'INSERT INTO subjects (id, code, name, description, color_hex) VALUES (?, ?, ?, ?, ?)',
    );
    for (const s of SEED_SUBJECTS) {
      insertSubject.run(s.id, s.code, s.name, s.description, s.colorHex);
    }

    // Topics
    const insertTopic = db.prepare(
      'INSERT INTO topics (id, subject_id, grade_level, name) VALUES (?, ?, ?, ?)',
    );
    insertTopic.run('top-1', 'sub-bindo', 5, 'Idiom dan Ungkapan');
    insertTopic.run('top-2', 'sub-bindo', 6, 'Kata Baku dan Majas');
    insertTopic.run('top-3', 'sub-english', 3, 'Animals, Fruits, and Colors');
    insertTopic.run('top-4', 'sub-math', 4, 'Bangun Datar dan Pecahan');
    insertTopic.run('top-5', 'sub-ipas', 4, 'Fotosintesis dan Ekosistem');
    insertTopic.run('top-6', 'sub-pancasila', 4, 'Simbol Pancasila & Kebersamaan');

    // Demo Users (passwords hashed via scrypt)
    const adminPass = process.env.ADMIN_DEFAULT_PASSCODE || 'AdminKomodo2026!';
    const insertUser = db.prepare(
      `INSERT INTO profiles (id, email, password_hash, full_name, display_name, role, student_id_code, grade_level, school_name, normalized_name, normalized_school)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertUser.run(
      'usr-admin',
      'admin@eduzone.id',
      hashPassword(adminPass),
      'Administrator EduZone',
      'Admin Utama',
      'super_admin',
      null,
      null,
      null,
      null,
      null,
    );
    insertUser.run(
      'usr-teacher',
      'guru@eduzone.id',
      hashPassword('GuruKomodo2026!'),
      'Ibu Sari Kusuma, S.Pd.',
      'Bu Sari',
      'teacher',
      null,
      null,
      null,
      null,
      null,
    );
    const demoSchool = 'SD Negeri Harapan Bangsa';
    const normDemoSchool = normalizeSchoolName(demoSchool);
    insertUser.run(
      'usr-student-1',
      'siswa@eduzone.id',
      hashPassword('SiswaKomodo2026!'),
      'Raka Pratama',
      'Raka P.',
      'student',
      'NIS-5A-001',
      5,
      demoSchool,
      normalizeStudentName('Raka Pratama'),
      normDemoSchool,
    );
    insertUser.run(
      'usr-student-2',
      'nadia@eduzone.id',
      hashPassword('SiswaKomodo2026!'),
      'Nadia Putri',
      'Nadia P.',
      'student',
      'NIS-5A-002',
      5,
      demoSchool,
      normalizeStudentName('Nadia Putri'),
      normDemoSchool,
    );
    insertUser.run(
      'usr-student-3',
      'bima@eduzone.id',
      hashPassword('SiswaKomodo2026!'),
      'Bima Saputra',
      'Bima S.',
      'student',
      'NIS-5A-003',
      5,
      demoSchool,
      normalizeStudentName('Bima Saputra'),
      normDemoSchool,
    );
    insertUser.run(
      'usr-student-4',
      'kirana@eduzone.id',
      hashPassword('SiswaKomodo2026!'),
      'Kirana Dewi',
      'Kirana D.',
      'student',
      'NIS-4B-001',
      4,
      demoSchool,
      normalizeStudentName('Kirana Dewi'),
      normDemoSchool,
    );

    // Demo Classes
    const insertClass = db.prepare(
      'INSERT INTO classes (id, name, grade_level, class_code, teacher_id, description) VALUES (?, ?, ?, ?, ?, ?)',
    );
    insertClass.run('cls-5a', 'Kelas 5A Nusantara', 5, 'KMD5A', 'usr-teacher', 'Kelas 5A SD Negeri Harapan Bangsa');
    insertClass.run('cls-4b', 'Kelas 4B Komodo', 4, 'KMD4B', 'usr-teacher', 'Kelas 4B SD Negeri Harapan Bangsa');

    const insertMember = db.prepare('INSERT INTO class_members (id, class_id, student_id) VALUES (?, ?, ?)');
    insertMember.run('cm-1', 'cls-5a', 'usr-student-1');
    insertMember.run('cm-2', 'cls-5a', 'usr-student-2');
    insertMember.run('cm-3', 'cls-5a', 'usr-student-3');
    insertMember.run('cm-4', 'cls-4b', 'usr-student-4');

    // Question Bank
    db.prepare(
      'INSERT INTO question_banks (id, name, description, owner_id, is_shared) VALUES (?, ?, ?, ?, ?)',
    ).run('bank-nasional', 'Bank Soal Kurikulum Merdeka SD', 'Koleksi soal terkurasi kelas 1-6 SD', 'usr-teacher', 1);

    // Seed 84+ Questions
    const insertQ = db.prepare(
      `INSERT INTO questions (
        id, bank_id, title, hidden_answer, category, subject_id, grade_level, difficulty,
        clue, explanation, image_key, learning_objective, points, time_limit_seconds,
        allowed_attempts, game_mode, creator_id, is_public, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const q of SEED_QUESTIONS) {
      insertQ.run(
        q.id,
        'bank-nasional',
        q.title,
        q.hiddenAnswer,
        q.category,
        q.subjectId,
        q.gradeLevel,
        q.difficulty,
        q.clue,
        q.explanation,
        q.imageKey ?? null,
        q.learningObjective,
        q.points,
        q.timeLimitSeconds,
        q.allowedAttempts,
        q.gameMode,
        'usr-teacher',
        1,
        'published',
      );
    }

    // Seed 6 Featured Games across different modes and 3D environments
    const defaultRules = JSON.stringify({
      correctLetterPoints: 10,
      completeWordBonus: 50,
      completePhraseBonus: 100,
      noMistakeBonus: 30,
      timeBonusPerSecond: 1,
    });
    const insertGame = db.prepare(
      `INSERT INTO games (
        id, title, description, creator_id, subject_id, grade_level, game_mode, environment,
        difficulty, max_questions, time_limit_seconds, allowed_attempts, allow_hints, allow_skip,
        sound_enabled, music_enabled, language, visibility, status, scoring_rules
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const gamesToSeed = [
      {
        id: 'game-bindo-idiom',
        title: 'Petualangan Idiom & Kata Baku',
        description: 'Tebak ungkapan, idiom, dan kata baku Bahasa Indonesia bersama Komodo di Pulau Komodo.',
        subjectId: 'sub-bindo',
        grade: 5,
        mode: 'phrase',
        env: 'komodo_island',
        diff: 'sedang',
        qPrefix: 'q-bi-',
      },
      {
        id: 'game-english-safari',
        title: 'Safari Kosakata Bahasa Inggris',
        description: 'Kenali kosakata hewan, buah, dan benda dalam Bahasa Inggris dengan petunjuk visual.',
        subjectId: 'sub-english',
        grade: 3,
        mode: 'english_vocab',
        env: 'tropical_forest',
        diff: 'mudah',
        qPrefix: 'q-en-',
      },
      {
        id: 'game-math-temple',
        title: 'Teka-Teki Candi Matematika',
        description: 'Taklukkan istilah geometri, pecahan, dan operasi hitung di Candi Kuno.',
        subjectId: 'sub-math',
        grade: 4,
        mode: 'definition',
        env: 'ancient_temple',
        diff: 'sedang',
        qPrefix: 'q-mt-',
      },
      {
        id: 'game-ipas-ocean',
        title: 'Ekspedisi Sains & Tata Surya',
        description: 'Jelajahi fotosintesis, ekosistem, dan antariksa bersama Komodo Penjelajah.',
        subjectId: 'sub-ipas',
        grade: 5,
        mode: 'classic',
        env: 'space_exploration',
        diff: 'sedang',
        qPrefix: 'q-ip-',
      },
      {
        id: 'game-pancasila-peak',
        title: 'Puncak Nilai Pancasila',
        description: 'Pahami simbol sila, gotong royong, dan Bhinneka Tunggal Ika di Puncak Pegunungan.',
        subjectId: 'sub-pancasila',
        grade: 4,
        mode: 'phrase',
        env: 'mountain_adventure',
        diff: 'mudah',
        qPrefix: 'q-pp-',
      },
      {
        id: 'game-picture-rescue',
        title: 'Tebak Gambar Bawah Laut',
        description: 'Tebak kata berdasarkan ilustrasi visual yang lucu dan mendidik.',
        subjectId: 'sub-english',
        grade: 3,
        mode: 'picture',
        env: 'underwater_world',
        diff: 'mudah',
        qPrefix: 'PIC',
      },
    ];

    const insertGQ = db.prepare(
      'INSERT INTO game_questions (id, game_id, question_id, sort_order) VALUES (?, ?, ?, ?)',
    );
    for (const g of gamesToSeed) {
      insertGame.run(
        g.id,
        g.title,
        g.description,
        'usr-teacher',
        g.subjectId,
        g.grade,
        g.mode,
        g.env,
        g.diff,
        6,
        60,
        4,
        1,
        1,
        1,
        0,
        'id',
        'public',
        'published',
        defaultRules,
      );
      const matched =
        g.qPrefix === 'PIC'
          ? SEED_QUESTIONS.filter((q) => Boolean(q.imageKey)).slice(0, 6)
          : SEED_QUESTIONS.filter((q) => q.id.startsWith(g.qPrefix)).slice(0, 6);
      matched.forEach((q, idx) => {
        insertGQ.run(`gq-${g.id}-${idx}`, g.id, q.id, idx);
      });
    }

    // Achievements
    const insertAch = db.prepare(
      'INSERT INTO achievements (id, code, name, description, icon_key, tier) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const a of SEED_ACHIEVEMENTS) {
      insertAch.run(a.id, a.code, a.name, a.description, a.iconKey, a.tier);
    }

    // Seed realistic student scores & unlocked badges
    const insertScore = db.prepare(
      `INSERT INTO student_scores (id, student_id, game_id, subject_id, score, accuracy, questions_total, questions_correct)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    insertScore.run('sc-1', 'usr-student-1', 'game-bindo-idiom', 'sub-bindo', 420, 83, 6, 5);
    insertScore.run('sc-2', 'usr-student-1', 'game-english-safari', 'sub-english', 380, 100, 6, 6);
    insertScore.run('sc-3', 'usr-student-2', 'game-bindo-idiom', 'sub-bindo', 510, 100, 6, 6);
    insertScore.run('sc-4', 'usr-student-3', 'game-math-temple', 'sub-math', 290, 67, 6, 4);
    insertScore.run('sc-5', 'usr-student-4', 'game-pancasila-peak', 'sub-pancasila', 360, 83, 6, 5);

    const insertSA = db.prepare(
      'INSERT INTO student_achievements (id, student_id, achievement_id) VALUES (?, ?, ?)',
    );
    insertSA.run('sa-1', 'usr-student-1', 'ach-1');
    insertSA.run('sa-2', 'usr-student-1', 'ach-4');
    insertSA.run('sa-3', 'usr-student-2', 'ach-1');
    insertSA.run('sa-4', 'usr-student-2', 'ach-5');

    // Assignments for Kelas 5A
    db.prepare(
      `INSERT INTO assignments (id, game_id, class_id, teacher_id, due_date, max_attempts, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('asg-1', 'game-bindo-idiom', 'cls-5a', 'usr-teacher', '2026-12-20', 3, 'active');
    db.prepare(
      `INSERT INTO assignments (id, game_id, class_id, teacher_id, due_date, max_attempts, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('asg-2', 'game-ipas-ocean', 'cls-5a', 'usr-teacher', '2026-12-25', 3, 'active');

    // Default App Settings
    db.prepare(
      `INSERT INTO app_settings (id, app_name, default_allowed_attempts, default_time_limit_seconds, ai_enabled, allow_public_registration, maintenance_mode)
       VALUES (1, 'EduZone Komodo Word Rescue', 4, 60, 1, 1, 0)`,
    ).run();

    // Initial Audit Log
    writeAuditLog(
      'usr-admin',
      'Administrator EduZone',
      'super_admin',
      'SYSTEM_SEED',
      'database',
      'init',
      'Inisialisasi awal basis data EduZone Komodo Word Rescue dengan 84 soal SD.',
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
