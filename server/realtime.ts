import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { AdventureEnvironment, LiveParticipant, LiveSessionState, QuestionItem } from '../src/types/index.js';
import { db } from './db.js';

interface InternalLiveRoom {
  pin: string;
  sessionId: string;
  gameId: string;
  gameTitle: string;
  environment: AdventureEnvironment;
  hostId: string;
  status: 'lobby' | 'active' | 'paused' | 'ended';
  currentQuestionIndex: number;
  questionStartedAt: number | null;
  timeLimitSeconds: number;
  allowedAttempts: number;
  questions: QuestionItem[];
  participants: Map<string, LiveParticipant & { answeredQuestions: Set<number> }>;
  sockets: Set<WebSocket>;
}

const rooms = new Map<string, InternalLiveRoom>();

function maskWord(answer: string): string {
  return answer
    .toUpperCase()
    .split('')
    .map((ch) => (/[A-Z]/.test(ch) ? '_' : ch))
    .join('');
}

function serializeRoom(room: InternalLiveRoom): LiveSessionState {
  const q = room.questions[room.currentQuestionIndex] ?? null;
  const revealAll = room.status === 'ended';

  return {
    pin: room.pin,
    gameId: room.gameId,
    gameTitle: room.gameTitle,
    environment: room.environment,
    hostId: room.hostId,
    status: room.status,
    currentQuestionIndex: room.currentQuestionIndex,
    totalQuestions: room.questions.length,
    questionStartedAt: room.questionStartedAt,
    timeLimitSeconds: q?.timeLimitSeconds ?? room.timeLimitSeconds,
    allowedAttempts: q?.allowedAttempts ?? room.allowedAttempts,
    currentQuestion: q
      ? {
          id: q.id,
          title: q.title,
          category: q.category,
          subjectId: q.subjectId,
          subjectName: q.subjectName,
          gradeLevel: q.gradeLevel,
          difficulty: q.difficulty,
          clue: q.clue,
          imageKey: q.imageKey,
          imageUrl: q.imageUrl,
          audioText: q.audioText,
          learningObjective: q.learningObjective,
          points: q.points,
          timeLimitSeconds: q.timeLimitSeconds,
          allowedAttempts: q.allowedAttempts,
          gameMode: q.gameMode,
          creatorId: q.creatorId,
          isPublic: q.isPublic,
          status: q.status,
          createdAt: q.createdAt,
          maskedPattern: maskWord(q.hiddenAnswer),
          wordLength: q.hiddenAnswer.replace(/\s+/g, '').length,
        }
      : null,
    revealedAnswer: revealAll && q ? q.hiddenAnswer : undefined,
    revealedExplanation: revealAll && q ? q.explanation : undefined,
    participants: Array.from(room.participants.values())
      .map(({ answeredQuestions: _ignored, ...rest }) => rest)
      .sort((a, b) => b.score - a.score),
  };
}

function broadcastRoom(room: InternalLiveRoom, eventType = 'session:state', extra?: Record<string, unknown>) {
  const payload = JSON.stringify({
    type: eventType,
    state: serializeRoom(room),
    ...extra,
  });
  for (const ws of room.sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function createLiveRoom(gameId: string, hostId: string): LiveSessionState {
  const game = db
    .prepare('SELECT * FROM games WHERE id = ?')
    .get(gameId) as
    | {
        id: string;
        title: string;
        environment: AdventureEnvironment;
        time_limit_seconds: number;
        allowed_attempts: number;
        max_questions: number;
        subject_id: string;
      }
    | undefined;

  if (!game) {
    throw new Error('Permainan tidak ditemukan.');
  }

  let rows = db
    .prepare(
      `SELECT q.*, s.name as subject_name
       FROM game_questions gq
       JOIN questions q ON q.id = gq.question_id
       JOIN subjects s ON s.id = q.subject_id
       WHERE gq.game_id = ?
       ORDER BY gq.sort_order ASC`,
    )
    .all(gameId) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    rows = db
      .prepare(
        `SELECT q.*, s.name as subject_name
         FROM questions q
         JOIN subjects s ON s.id = q.subject_id
         WHERE q.subject_id = ?
         LIMIT ?`,
      )
      .all(game.subject_id, game.max_questions || 6) as Array<Record<string, unknown>>;
  }

  if (rows.length === 0) {
    throw new Error('Permainan ini belum memiliki soal.');
  }

  const questions: QuestionItem[] = rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    hiddenAnswer: String(r.hidden_answer),
    category: String(r.category),
    subjectId: String(r.subject_id),
    subjectName: String(r.subject_name ?? ''),
    gradeLevel: Number(r.grade_level),
    difficulty: r.difficulty as QuestionItem['difficulty'],
    clue: String(r.clue),
    explanation: String(r.explanation),
    imageKey: r.image_key ? String(r.image_key) : null,
    imageUrl: r.image_url ? String(r.image_url) : null,
    learningObjective: String(r.learning_objective ?? ''),
    points: Number(r.points),
    timeLimitSeconds: Number(r.time_limit_seconds),
    allowedAttempts: Number(r.allowed_attempts),
    gameMode: r.game_mode as QuestionItem['gameMode'],
    creatorId: String(r.creator_id),
    isPublic: Boolean(r.is_public),
    status: r.status as 'published' | 'draft',
    createdAt: String(r.created_at),
  }));

  let pin = '';
  do {
    pin = String(Math.floor(100000 + Math.random() * 900000));
  } while (rooms.has(pin));

  const sessionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO game_sessions (id, pin, game_id, host_id, session_type, status, current_question_index)
     VALUES (?, ?, ?, ?, 'live_classroom', 'lobby', 0)`,
  ).run(sessionId, pin, gameId, hostId);

  const room: InternalLiveRoom = {
    pin,
    sessionId,
    gameId,
    gameTitle: game.title,
    environment: game.environment,
    hostId,
    status: 'lobby',
    currentQuestionIndex: 0,
    questionStartedAt: null,
    timeLimitSeconds: game.time_limit_seconds,
    allowedAttempts: game.allowed_attempts,
    questions,
    participants: new Map(),
    sockets: new Set(),
  };

  rooms.set(pin, room);
  return serializeRoom(room);
}

export function getLiveRoomState(pin: string): LiveSessionState | null {
  const room = rooms.get(pin);
  return room ? serializeRoom(room) : null;
}

export function getQuestionAnswerForPin(pin: string, questionIndex: number): {
  hiddenAnswer: string;
  explanation: string;
} | null {
  const room = rooms.get(pin);
  if (!room) return null;
  const q = room.questions[questionIndex];
  if (!q) return null;
  return { hiddenAnswer: q.hiddenAnswer, explanation: q.explanation };
}

export function setupRealtimeWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws/live' });
  wss.on('error', (err) => {
    console.error('Realtime WebSocket error:', err);
  });

  wss.on('connection', (ws) => {
    let joinedPin: string | null = null;
    let participantId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type: string;
          pin?: string;
          participantId?: string;
          userId?: string | null;
          displayName?: string;
          teamName?: string;
          hostId?: string;
          letter?: string;
          guessedWord?: string;
          solved?: boolean;
          wrongCount?: number;
          timeRemaining?: number;
        };

        const pin = String(msg.pin ?? joinedPin ?? '').trim();
        const room = rooms.get(pin);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: 'Kode PIN kelas tidak ditemukan.' }));
          return;
        }

        if (msg.type === 'host:attach') {
          joinedPin = pin;
          room.sockets.add(ws);
          ws.send(JSON.stringify({ type: 'session:state', state: serializeRoom(room) }));
          return;
        }

        if (msg.type === 'player:join') {
          joinedPin = pin;
          room.sockets.add(ws);
          const pid = msg.participantId || crypto.randomUUID();
          participantId = pid;

          if (!room.participants.has(pid)) {
            const displayName = String(msg.displayName ?? 'Petualang Kata').trim().slice(0, 32) || 'Petualang Kata';
            const teamName = msg.teamName ? String(msg.teamName).trim().slice(0, 24) : undefined;
            room.participants.set(pid, {
              id: pid,
              userId: msg.userId ?? null,
              displayName,
              teamName,
              score: 0,
              correctCount: 0,
              wrongCount: 0,
              currentQuestionIndex: room.currentQuestionIndex,
              finishedCurrent: false,
              connected: true,
              answeredQuestions: new Set(),
            });

            db.prepare(
              `INSERT OR IGNORE INTO session_players (id, session_id, user_id, display_name, team_name)
               VALUES (?, ?, ?, ?, ?)`,
            ).run(pid, room.sessionId, msg.userId ?? null, displayName, teamName ?? null);
          } else {
            const existing = room.participants.get(pid)!;
            existing.connected = true;
          }

          ws.send(
            JSON.stringify({
              type: 'player:joined',
              participantId: pid,
              state: serializeRoom(room),
            }),
          );
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:start') {
          if (msg.hostId !== room.hostId) return;
          room.status = 'active';
          room.currentQuestionIndex = 0;
          room.questionStartedAt = Date.now();
          room.participants.forEach((p) => {
            p.finishedCurrent = false;
            p.currentQuestionIndex = 0;
          });
          db.prepare(
            `UPDATE game_sessions SET status = 'active', started_at = datetime('now'), current_question_index = 0 WHERE id = ?`,
          ).run(room.sessionId);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:pause') {
          if (msg.hostId !== room.hostId) return;
          room.status = 'paused';
          db.prepare(`UPDATE game_sessions SET status = 'paused' WHERE id = ?`).run(room.sessionId);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:resume') {
          if (msg.hostId !== room.hostId) return;
          room.status = 'active';
          db.prepare(`UPDATE game_sessions SET status = 'active' WHERE id = ?`).run(room.sessionId);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:next') {
          if (msg.hostId !== room.hostId) return;
          const nextIdx = room.currentQuestionIndex + 1;
          if (nextIdx >= room.questions.length) {
            room.status = 'ended';
            db.prepare(
              `UPDATE game_sessions SET status = 'ended', ended_at = datetime('now') WHERE id = ?`,
            ).run(room.sessionId);
          } else {
            room.currentQuestionIndex = nextIdx;
            room.questionStartedAt = Date.now();
            room.participants.forEach((p) => {
              p.finishedCurrent = false;
              p.currentQuestionIndex = nextIdx;
            });
            db.prepare(
              `UPDATE game_sessions SET current_question_index = ? WHERE id = ?`,
            ).run(nextIdx, room.sessionId);
          }
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'host:end') {
          if (msg.hostId !== room.hostId) return;
          room.status = 'ended';
          db.prepare(
            `UPDATE game_sessions SET status = 'ended', ended_at = datetime('now') WHERE id = ?`,
          ).run(room.sessionId);
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'player:submit_question') {
          const pid = msg.participantId || participantId;
          if (!pid) return;
          const player = room.participants.get(pid);
          const q = room.questions[room.currentQuestionIndex];
          if (!player || !q || room.status !== 'active') return;
          if (player.answeredQuestions.has(room.currentQuestionIndex)) return;

          player.answeredQuestions.add(room.currentQuestionIndex);
          player.finishedCurrent = true;

          // Server-authoritative verification & scoring
          const normalizedSubmitted = String(msg.guessedWord ?? '')
            .trim()
            .toUpperCase()
            .replace(/\s+/g, ' ');
          const expected = q.hiddenAnswer.trim().toUpperCase().replace(/\s+/g, ' ');
          const isSolved = normalizedSubmitted === expected && msg.solved !== false;
          const wrongCount = Math.max(0, Math.min(10, Number(msg.wrongCount ?? 0)));
          const timeLeft = Math.max(0, Math.min(q.timeLimitSeconds, Number(msg.timeRemaining ?? 0)));

          let awarded = 0;
          if (isSolved) {
            const letterCount = expected.replace(/\s+/g, '').length;
            const phraseBonus = expected.includes(' ') ? 100 : 50;
            const cleanBonus = wrongCount === 0 ? 30 : 0;
            awarded = letterCount * 10 + phraseBonus + cleanBonus + Math.floor(timeLeft);
            player.correctCount += 1;
          } else {
            player.wrongCount += 1;
          }
          player.score += awarded;

          db.prepare(
            `UPDATE session_players SET score = ?, correct_count = ?, wrong_count = ? WHERE id = ?`,
          ).run(player.score, player.correctCount, player.wrongCount, player.id);

          db.prepare(
            `INSERT INTO game_answers (id, session_id, player_id, question_id, solved, attempts_used, points_awarded)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            crypto.randomUUID(),
            room.sessionId,
            player.id,
            q.id,
            isSolved ? 1 : 0,
            wrongCount,
            awarded,
          );

          ws.send(
            JSON.stringify({
              type: 'player:answer_result',
              solved: isSolved,
              pointsAwarded: awarded,
              correctAnswer: q.hiddenAnswer,
              explanation: q.explanation,
            }),
          );
          broadcastRoom(room);
        }
      } catch {
        // Ignore malformed socket frames cleanly
      }
    });

    ws.on('close', () => {
      if (joinedPin && rooms.has(joinedPin)) {
        const room = rooms.get(joinedPin)!;
        room.sockets.delete(ws);
        if (participantId && room.participants.has(participantId)) {
          room.participants.get(participantId)!.connected = false;
          broadcastRoom(room);
        }
      }
    });
  });

  return wss;
}
