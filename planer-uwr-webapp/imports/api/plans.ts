import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { ReactiveVar } from 'meteor/reactive-var';
import { createPlanData, manualEntry, Plan, planSchema } from '../domain/plans/schema';
import { PlanStorage, exportPlans as encodePlans, importPlans as decodePlans } from '../domain/plans/storage';
import { CatalogRecords } from './catalog';

import { addCourseImpl } from '../domain/plans/entries';
export { addCourseImpl, moveCourseImpl, removeCourseImpl } from '../domain/plans/entries';
export { courseEntrySchema, planSchema, semesterSchema } from '../domain/plans/schema';
export type { CourseEntry, Plan, Semester } from '../domain/plans/schema';

export const Plans = new Mongo.Collection<Plan>(null);
export const planStorageError = new ReactiveVar<string | null>(null);
let storage: PlanStorage | undefined;

if (Meteor.isClient) {
  try {
    const local = new PlanStorage(window.localStorage);
    const plans = local.load();
    plans.forEach(plan => Plans.insert(plan));
    storage = local;
  } catch {
    planStorageError.set('Nie udało się odczytać planów. Zapis jest wstrzymany, aby chronić dane w przeglądarce.');
  }
}

export function newId() {
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function persist(plans: Plan[]) {
  if (!storage) return false;
  try {
    storage.save(plans);
    planStorageError.set(null);
    return true;
  } catch {
    planStorageError.set('Nie zapisano zmian. Sprawdź wolne miejsce w przeglądarce lub zmiany w innej karcie.');
    return false;
  }
}

export function createPlan({ name, semesterCount }: { name: string; semesterCount: number }) {
  const plan = createPlanData(newId(), name, semesterCount);
  if (!persist([...Plans.find().fetch(), plan])) return;
  return Plans.insert(plan);
}

export function savePlan(plan: Plan) {
  const validated = planSchema.parse(plan);
  const plans = Plans.find().fetch();
  if (!plans.some(item => item._id === validated._id)) return false;
  if (!persist(plans.map(item => item._id === validated._id ? validated : item))) return false;
  const { _id, ...fields } = validated;
  Plans.update(_id, { $set: fields });
  return true;
}

export function addCustomCourse(plan: Plan, semester: number, name: string, value?: number) {
  const entry = manualEntry(newId(), name, value);
  const target = plan.semesters[semester - 1];
  if (!target) return false;
  const updated = addCourseImpl(plan, entry, semester, target.courses.length);
  return !!updated && savePlan(updated);
}

export const exportPlans = () => encodePlans(Plans.find().fetch());

export function importPlans(contents: string) {
  const current = Plans.find().fetch();
  const known = new Set(CatalogRecords.find().fetch().map(item => item.record.uid));
  const result = decodePlans(contents, current, known);
  if (result.added) {
    if (!persist(result.plans)) throw new Error('Storage unavailable');
    result.plans.slice(current.length).forEach(plan => Plans.insert(plan));
  }
  return result;
}
