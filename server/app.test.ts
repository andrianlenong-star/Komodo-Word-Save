import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import app from '../api/index';
import { normalizeVercelApiUrl } from './app';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('normalizeVercelApiUrl restores rewritten /api?__api_path=... URLs and preserves query strings', () => {
  assert.equal(
    normalizeVercelApiUrl('/api?__api_path=public/catalog'),
    '/api/public/catalog',
  );
  assert.equal(
    normalizeVercelApiUrl('/api?__api_path=play/quick-mode/classic&subjectId=sub-math&grade=4'),
    '/api/play/quick-mode/classic?subjectId=sub-math&grade=4',
  );
  assert.equal(
    normalizeVercelApiUrl('/api/public/catalog?foo=1'),
    '/api/public/catalog?foo=1',
  );
  assert.equal(normalizeVercelApiUrl('/api?__api_path='), '/api');
});

test('Vercel serverless Express export serves /api/public/catalog and rewritten /api?__api_path=public/catalog with 200 OK', async () => {
  await withServer(async (baseUrl) => {
    const directRes = await fetch(`${baseUrl}/api/public/catalog`);
    assert.equal(directRes.status, 200);
    const directJson = (await directRes.json()) as {
      subjects: unknown[];
      games: unknown[];
      leaderboard: unknown[];
      stats: { totalQuestions: number; totalGames: number };
    };
    assert.ok(directJson.subjects.length >= 6);
    assert.ok(directJson.games.length >= 6);
    assert.ok(directJson.stats.totalQuestions >= 80);

    const rewrittenRes = await fetch(`${baseUrl}/api?__api_path=public/catalog`);
    assert.equal(rewrittenRes.status, 200);
    const rewrittenJson = (await rewrittenRes.json()) as {
      subjects: unknown[];
      games: unknown[];
    };
    assert.equal(rewrittenJson.subjects.length, directJson.subjects.length);
    assert.equal(rewrittenJson.games.length, directJson.games.length);
  });
});

test('Vercel serverless Express export serves quick-mode questions and health check cleanly', async () => {
  await withServer(async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/api?__api_path=health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const quickRes = await fetch(
      `${baseUrl}/api?__api_path=play/quick-mode/classic&subjectId=sub-bindo`,
    );
    assert.equal(quickRes.status, 200);
    const quickJson = (await quickRes.json()) as { questions: Array<{ id: string }> };
    assert.ok(quickJson.questions.length > 0);
  });
});

test('Vercel serverless Express export handles student login and unknown /api JSON 404 cleanly', async () => {
  await withServer(async (baseUrl) => {
    const loginRes = await fetch(`${baseUrl}/api?__api_path=auth/student-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Raka Pratama',
        gradeLevel: 5,
        schoolName: 'SD Negeri Harapan Bangsa',
      }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { token: string; user: { fullName: string } };
    assert.ok(loginJson.token.length > 10);
    assert.equal(loginJson.user.fullName, 'Raka Pratama');

    const unknownRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
    const unknownJson = (await unknownRes.json()) as { error: string };
    assert.match(unknownJson.error, /tidak ditemukan/i);
  });
});
