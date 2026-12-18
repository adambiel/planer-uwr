import { Meteor } from 'meteor/meteor';
import assert from 'assert';
import { courseSchema } from '../imports/api/courses';
import { planSchema } from '../imports/api/plans';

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
