import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanDisplayText,
  normalizeSchoolName,
  normalizeStudentName,
  sanitizePublicEmail,
  validateStudentAuthInput,
} from './studentIdentity.ts';

describe('studentIdentity helpers', () => {
  it('cleans extra whitespace for display text', () => {
    assert.equal(cleanDisplayText('  Raka   Pratama  '), 'Raka Pratama');
    assert.equal(cleanDisplayText('  SDN   01   Pagi\t'), 'SDN 01 Pagi');
  });

  it('normalizes student names consistently across casing and whitespace', () => {
    assert.equal(normalizeStudentName('  Raka   Pratama '), 'raka pratama');
    assert.equal(normalizeStudentName('RAKA PRATAMA'), 'raka pratama');
    assert.equal(normalizeStudentName('Raka  Pratama'), normalizeStudentName('raka pratama'));
  });

  it('normalizes school names consistently across casing, spacing, and dots', () => {
    assert.equal(normalizeSchoolName('  SDN   01   Pagi '), 'sdn 01 pagi');
    assert.equal(normalizeSchoolName('S.D.N. 01 Pagi'), 'sdn 01 pagi');
    assert.equal(normalizeSchoolName('SD N 01 Pagi'), 'sdn 01 pagi');
    assert.equal(
      normalizeSchoolName('SD Negeri Harapan Bangsa'),
      normalizeSchoolName('  sd   negeri   harapan bangsa  '),
    );
  });

  it('validates complete 3-field student registration/login payloads', () => {
    const res = validateStudentAuthInput({
      fullName: '  Alya   Putri  ',
      gradeLevel: 4,
      schoolName: '  SDN 05   Menteng ',
    });
    assert.equal(res.valid, true);
    assert.equal(res.data?.fullName, 'Alya Putri');
    assert.equal(res.data?.displayName, 'Alya');
    assert.equal(res.data?.gradeLevel, 4);
    assert.equal(res.data?.schoolName, 'SDN 05 Menteng');
    assert.equal(res.data?.normalizedName, 'alya putri');
    assert.equal(res.data?.normalizedSchool, 'sdn 05 menteng');
  });

  it('rejects incomplete or invalid grade payloads with Bahasa Indonesia messages', () => {
    assert.equal(validateStudentAuthInput({ fullName: '', gradeLevel: 3, schoolName: 'SDN 1' }).valid, false);
    assert.equal(validateStudentAuthInput({ fullName: 'Budi', gradeLevel: 3, schoolName: '' }).valid, false);
    assert.equal(validateStudentAuthInput({ fullName: 'Budi', gradeLevel: 7, schoolName: 'SDN 1' }).valid, false);
    assert.equal(validateStudentAuthInput({ fullName: 'Budi', gradeLevel: 0, schoolName: 'SDN 1' }).valid, false);
  });

  it('sanitizes synthetic internal student emails while preserving real emails', () => {
    assert.equal(sanitizePublicEmail('student+usr-123@no-email.eduzone.local'), '');
    assert.equal(sanitizePublicEmail('guru@eduzone.id'), 'guru@eduzone.id');
  });
});
