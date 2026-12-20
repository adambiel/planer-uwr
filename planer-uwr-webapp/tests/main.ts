import { Meteor } from 'meteor/meteor';
import assert from 'assert';
import { courseSchema } from '../imports/api/courses';
import { planSchema } from '../imports/api/plans';
import { legacyCourseToCatalogRecords } from '../imports/api/catalog-compat';
import {
  catalogCourseSchema,
  ectsValueSchema,
  parseCatalogSnapshot,
  sourceQualifiedUid,
} from '../imports/domain/catalog';

describe('planer-uwr-webapp', function () {
  it('package.json has correct name', async function () {
    const { name } = await import('../package.json');
    assert.strictEqual(name, 'planer-uwr-webapp');
  });

  it('parses the existing course catalog format and normalizes ECTS and exam', function () {
    const course = courseSchema.parse({
      id: 12,
      name: 'Kurs testowy',
      courseType: 5,
      recommendedForFirstYear: false,
      owner: 1,
      effects: [],
      tags: [],
      url: '/kurs/12',
      ects: '6',
      hours: [],
      exam: 'Yes',
      description: '',
      source: 'courses',
      semester: '2025/26 letni',
    });

    assert.strictEqual(course.ects, 6);
    assert.strictEqual(course.exam, true);
    assert.strictEqual(course.source, 'courses');
  });

  it('accepts a no-login plan with source-qualified course entries', function () {
    const plan = planSchema.parse({
      name: 'Plan testowy',
      rulesetId: 'ruleset-id',
      semesters: [{
        semesterNumber: 1,
        isGap: false,
        courses: [
          { id: 12, source: 'courses' },
          { id: 12, source: 'offer' },
          { id: 1, source: 'custom' },
        ],
      }],
      customCourses: [],
      nextCustomId: 2,
    });

    assert.strictEqual(plan.semesters[0].courses.length, 3);
  });

  it('namespaces identical provider IDs so they cannot collide', function () {
    const iiUid = sourceQualifiedUid('ii-enrolment', 'fixture-id');
    const usosUid = sourceQualifiedUid('uwr-usos', 'fixture-id');

    assert.strictEqual(iiUid, 'ii-enrolment:fixture-id');
    assert.strictEqual(usosUid, 'uwr-usos:fixture-id');
    assert.notStrictEqual(iiUid, usosUid);
    assert.doesNotThrow(() => catalogCourseSchema.parse({
      uid: iiUid,
      provider: 'ii-enrolment',
      externalId: 'fixture-id',
      name: 'Kurs',
      sourceUrl: null,
    }));
    assert.throws(() => catalogCourseSchema.parse({
      uid: 'ii-enrolment:other-id',
      provider: 'ii-enrolment',
      externalId: 'fixture-id',
      name: 'Fixture course',
      sourceUrl: null,
    }));
  });

  it('represents missing ECTS explicitly as unknown rather than zero', function () {
    assert.deepStrictEqual(ectsValueSchema.parse({
      status: 'unknown',
      value: null,
    }), { status: 'unknown', value: null });
    assert.throws(() => ectsValueSchema.parse({ status: 'unknown', value: 0 }));
    assert.deepStrictEqual(ectsValueSchema.parse({
      status: 'estimated',
      value: 5,
    }), { status: 'estimated', value: 5 });
    assert.throws(() => ectsValueSchema.parse({ status: 'reported', value: -1 }));
  });

  it('accepts partial snapshots with valid source-qualified references', function () {
    const snapshot = parseCatalogSnapshot({
      manifest: {
        provider: 'ii-enrolment',
        snapshotId: 'test-snapshot',
        observedAt: 'test-time',
        completeness: 'partial',
        recordCounts: { courses: 1, courseEditions: 1, academicTerms: 1 },
        errors: [],
      },
      courses: [{
        uid: 'ii-enrolment:test-course',
        provider: 'ii-enrolment',
        externalId: 'test-course',
        name: 'Fixture course',
        sourceUrl: null,
      }],
      courseEditions: [{
        uid: 'ii-enrolment:test-edition',
        provider: 'ii-enrolment',
        externalId: 'test-edition',
        courseUid: 'ii-enrolment:test-course',
        academicTermUid: 'ii-enrolment:test-term',
        termLabel: null,
        ects: { status: 'unknown', value: null },
      }],
      academicTerms: [{
        uid: 'ii-enrolment:test-term',
        provider: 'ii-enrolment',
        externalId: 'test-term',
        name: 'Fixture term',
      }],
    });

    assert.strictEqual(snapshot.manifest.completeness, 'partial');
    assert.strictEqual(snapshot.courseEditions[0].ects.status, 'unknown');
    assert.throws(() => parseCatalogSnapshot({
      ...snapshot,
      courseEditions: [{
        ...snapshot.courseEditions[0],
        courseUid: 'ii-enrolment:missing-course',
      }],
    }), /references missing course/);
    assert.throws(() => parseCatalogSnapshot({
      ...snapshot,
      manifest: {
        ...snapshot.manifest,
        recordCounts: { ...snapshot.manifest.recordCounts, courseEditions: 2 },
      },
      courseEditions: [...snapshot.courseEditions, snapshot.courseEditions[0]],
    }), /UIDs must be globally unique/);
    assert.throws(() => parseCatalogSnapshot({
      ...snapshot,
      manifest: {
        ...snapshot.manifest,
        recordCounts: { ...snapshot.manifest.recordCounts, academicTerms: 2 },
      },
      academicTerms: [...snapshot.academicTerms, snapshot.academicTerms[0]],
    }), /UIDs must be globally unique/);
    assert.throws(() => parseCatalogSnapshot({
      ...snapshot,
      courseEditions: [{
        ...snapshot.courseEditions[0],
        uid: snapshot.courses[0].uid,
        externalId: snapshot.courses[0].externalId,
      }],
    }), /UIDs must be globally unique/);
  });

  it('rejects manifests whose counts do not match records', function () {
    assert.throws(() => parseCatalogSnapshot({
      manifest: {
        provider: 'uwr-usos',
        snapshotId: 'snapshot-1',
        observedAt: '2026-12-20T12:00:00Z',
        completeness: 'unknown',
        recordCounts: { courses: 1, courseEditions: 0, academicTerms: 0 },
        errors: [],
      },
      courses: [],
      courseEditions: [],
      academicTerms: [],
    }), /record counts/);
  });

  it('adapts a legacy Informatics course without changing its old schema', function () {
    const legacy = courseSchema.parse({
      id: 12,
      name: 'Kurs legacy',
      courseType: 5,
      recommendedForFirstYear: false,
      owner: 1,
      effects: [],
      tags: [],
      url: '/kurs/12',
      ects: '6',
      hours: [],
      exam: 'Yes',
      description: '',
      source: 'courses',
      semester: '2025/26 letni',
    });
    const adapted = legacyCourseToCatalogRecords(legacy);

    assert.strictEqual(adapted.course.uid, 'ii-enrolment:12');
    assert.strictEqual(adapted.edition.courseUid, adapted.course.uid);
    assert.strictEqual(adapted.edition.termLabel, '2025/26 letni');
    assert.deepStrictEqual(adapted.edition.ects, { status: 'reported', value: 6 });
  });

  if (Meteor.isClient) {
    it('client is not server', function () {
      assert.strictEqual(Meteor.isServer, false);
    });
  }

  if (Meteor.isServer) {
    it('server is not client', function () {
      assert.strictEqual(Meteor.isClient, false);
    });
  }
});
