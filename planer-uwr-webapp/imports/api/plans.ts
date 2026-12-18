import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { Tracker } from 'meteor/tracker';
import * as z from 'zod';

import { shortNameByType } from '../utils';
import { Course } from './courses';
import { Rulesets } from './rulesets';

export const courseEntrySchema = z.object({
  id: z.number().int(),
  source: z.union([
    z.literal('courses'),
    z.literal('offer'),
    z.literal('custom'),
  ]),
});

export type CourseEntry = z.infer<typeof courseEntrySchema>;

export const semesterSchema = z.union([
  z.object({
    semesterNumber: z.number(),
    isGap: z.literal(false),
    courses: z.array(courseEntrySchema),
  }),
  z.object({
    isGap: z.literal(true),
  }),
]);

export type Semester = z.infer<typeof semesterSchema>;

const customCourseSchema = z.object({
  _id: z.string(),
  id: z.number().int(),
  source: z.literal('custom'),
  name: z.string(),
  courseType: z.number().int(),
  effects: z.array(z.number().int()),
  ects: z.number().int(),
});

export type CustomCourse = z.infer<typeof customCourseSchema>;

export const planSchema = z.object({
  name: z.string(),
  rulesetId: z.string(),
  semesters: z.array(semesterSchema),
  customCourses: z.array(customCourseSchema),
  nextCustomId: z.number().int().nonnegative(),
});

export interface Plan extends z.infer<typeof planSchema> {
  _id?: string;
}

/*
 * Plans are intentionally a client-only Mongo collection. Minimongo gives us
 * the same reactive query API used by the rest of the UI, while localStorage
 * makes the plans persistent without accounts or a server-side user identity.
 */
export const Plans = new Mongo.Collection<Plan>(null);

const LOCAL_STORAGE_KEY = 'planer-uwr:plans:v1';

if (Meteor.isClient) {
  // Restore saved plans before starting the persistence observer, so an empty
  // collection is never written over a user's existing localStorage data.
  try {
    const savedPlans = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (savedPlans) {
      const parsed: unknown = JSON.parse(savedPlans);
      if (!Array.isArray(parsed)) {
        throw new Error('Zapisane plany nie mają prawidłowego formatu.');
      }

      parsed.forEach((savedPlan: unknown) => {
        try {
          const plan = planSchema.parse(savedPlan);
          const savedId =
            typeof savedPlan === 'object' && savedPlan !== null &&
            '_id' in savedPlan && typeof savedPlan._id === 'string'
              ? savedPlan._id
              : undefined;
          Plans.insert({ ...plan, ...(savedId ? { _id: savedId } : {}) });
        } catch (error) {
          console.warn('Pominięto nieprawidłowy zapisany plan.', error);
        }
      });
    }
  } catch (error) {
    console.error('Nie udało się odczytać lokalnie zapisanych planów.', error);
  }

  Tracker.autorun(() => {
    const plans = Plans.find().fetch();
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(plans));
    } catch (error) {
      console.error('Nie udało się zapisać planów w przeglądarce.', error);
    }
  });
}

export const createPlan = ({ rulesetId, name }: {
  rulesetId: string;
  name: string;
}): string | undefined => {
  const validated = z.object({
    rulesetId: z.string(),
    name: z.string().min(4).max(64),
  }).parse({ rulesetId, name });

  const ruleset = Rulesets.findOne(validated.rulesetId);
  if (!ruleset) {
    return undefined;
  }

  return Plans.insert({
    name: validated.name,
    rulesetId: validated.rulesetId,
    semesters: Array.from({ length: ruleset.semesterCount }).map((_x, i) => ({
      semesterNumber: i + 1,
      isGap: false as const,
      courses: [],
    })),
    customCourses: [],
    nextCustomId: 1,
  });
};

export const savePlan = (plan: Plan): void => {
  if (!plan._id) {
    return;
  }
  const { _id, ...fields } = plan;
  Plans.update(_id, { $set: fields });
};

export const addCustomCourse = ({
  planId,
  name,
  courseType,
  ects,
  effects,
}: {
  planId: string;
  name: string;
  courseType: number;
  ects: number;
  effects: number[];
}): void => {
  const validated = z.object({
    planId: z.string(),
    name: z.string().nonempty().max(64),
    courseType: z.number().refine((type) => type in shortNameByType),
    ects: z.number().int().min(-100).max(100),
    effects: z.array(z.number().int()),
  }).parse({ planId, name, courseType, ects, effects });

  const plan = Plans.findOne(validated.planId);
  if (!plan) {
    return;
  }

  const newCourse: CustomCourse = {
    _id: `${Date.now()}-${plan.nextCustomId}`,
    id: plan.nextCustomId,
    source: 'custom',
    name: validated.name,
    courseType: validated.courseType,
    ects: validated.ects,
    effects: validated.effects,
  };

  plan.nextCustomId += 1;
  plan.customCourses.push(newCourse);
  savePlan(plan);
};

const exportFileSchema = z.object({
  format: z.literal('planer-uwr'),
  version: z.literal(1),
  plans: z.array(planSchema),
});

export const exportPlans = (): string => JSON.stringify({
  format: 'planer-uwr',
  version: 1,
  plans: Plans.find().fetch(),
}, null, 2);

export const importPlans = (contents: string): number => {
  const parsed = exportFileSchema.parse(JSON.parse(contents));
  parsed.plans.forEach((plan) => Plans.insert(plan));
  return parsed.plans.length;
};

export const moveCourseImpl = (
  plan: Plan,
  fromColumn: number,
  toColumn: number,
  fromIndex: number,
  toIndex: number,
) => {
  if (
    !Number.isInteger(fromColumn) || fromColumn < 0 ||
    !Number.isInteger(toColumn) || toColumn < 0 ||
    !Number.isInteger(fromIndex) || fromIndex < 0 ||
    !Number.isInteger(toIndex) || toIndex < 0
  ) {
    return;
  }

  const from = plan.semesters.find(
    (sem) => !sem.isGap && sem.semesterNumber === fromColumn,
  );
  const to = plan.semesters.find(
    (sem) => !sem.isGap && sem.semesterNumber === toColumn,
  );
  if (
    !from ||
    from.isGap ||
    fromIndex >= from.courses.length ||
    !to ||
    to.isGap ||
    toIndex > to.courses.length
  ) {
    return;
  }

  const [course] = from.courses.splice(fromIndex, 1);
  to.courses.splice(toIndex, 0, course);

  return plan;
};

export const addCourseImpl = (
  plan: Plan,
  course: Course,
  toColumn: number,
  toIndex: number,
) => {
  const to = plan.semesters.find(
    (sem) => !sem.isGap && sem.semesterNumber === toColumn,
  );
  if (!to || to.isGap || !Number.isInteger(toIndex) || toIndex < 0 || toIndex > to.courses.length) {
    return;
  }

  to.courses.splice(toIndex, 0, { id: course.id, source: course.source });
  return plan;
};

export const removeCourseImpl = (
  plan: Plan,
  fromColumn: number,
  fromIndex: number,
) => {
  const semester = plan.semesters.find(
    (sem) => !sem.isGap && sem.semesterNumber === fromColumn,
  );

  if (!semester || semester.isGap || !Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= semester.courses.length) {
    return;
  }

  semester.courses.splice(fromIndex, 1);
  return plan;
};
