import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateQuestionImportTemplateCsv,
  parseBulkQuestionsText,
  toCsvString,
} from './csvUtils';

test('parseBulkQuestionsText parses CSV rows, detects duplicates, and validates answers', () => {
  const csv = [
    'Jawaban,Petunjuk,Penjelasan,Kategori,Kelas,Kesulitan,Judul',
    '"SANGKURIANG","Legenda gunung Tangkuban Perahu","Kisah rakyat Jawa Barat","Cerita Rakyat",5,sedang,"Legenda Sangkuriang"',
    '"KOMODO","Kadal raksasa NTT","Satwa endemik Indonesia","Fauna",4,mudah,"Komodo"',
    '"123","Petunjuk pendek","Penjelasan",Matematika,2,mudah,"Invalid"',
  ].join('\n');

  const parsed = parseBulkQuestionsText(csv, ['KOMODO']);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].hiddenAnswer, 'SANGKURIANG');
  assert.equal(parsed[0].isDuplicate, false);
  assert.equal(parsed[0].validationError, undefined);

  assert.equal(parsed[1].hiddenAnswer, 'KOMODO');
  assert.equal(parsed[1].isDuplicate, true);

  assert.ok(parsed[2].validationError);
});

test('template and CSV export round-trip cleanly', () => {
  const template = generateQuestionImportTemplateCsv();
  const parsed = parseBulkQuestionsText(template);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].hiddenAnswer, 'BANTING TULANG');

  const exported = toCsvString(['Nama', 'Skor'], [['Budi, S.', 120]]);
  assert.equal(exported, 'Nama,Skor\n"Budi, S.",120');
});
