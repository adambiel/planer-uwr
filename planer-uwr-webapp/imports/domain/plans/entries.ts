import { CourseEntry, Plan } from './schema';

function copyPlan(plan: Plan) {
  return { ...plan, semesters: plan.semesters.map(semester => ({ ...semester, courses: [...semester.courses] })) };
}

export function moveCourseImpl(plan: Plan, fromColumn: number, toColumn: number, fromIndex: number, toIndex: number) {
  const next = copyPlan(plan);
  const from = next.semesters[fromColumn - 1];
  const to = next.semesters[toColumn - 1];
  if (!from || !to || !Number.isInteger(fromIndex) || !Number.isInteger(toIndex) ||
      fromIndex < 0 || fromIndex >= from.courses.length || toIndex < 0 || toIndex > to.courses.length) return;
  const [entry] = from.courses.splice(fromIndex, 1);
  to.courses.splice(toIndex, 0, entry);
  return next;
}

export function addCourseImpl(plan: Plan, entry: CourseEntry, toColumn: number, toIndex: number) {
  const next = copyPlan(plan);
  const target = next.semesters[toColumn - 1];
  if (!target || !Number.isInteger(toIndex) || toIndex < 0 || toIndex > target.courses.length) return;
  target.courses.splice(toIndex, 0, entry);
  return next;
}

export function removeCourseImpl(plan: Plan, fromColumn: number, fromIndex: number) {
  const next = copyPlan(plan);
  const target = next.semesters[fromColumn - 1];
  if (!target || !Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= target.courses.length) return;
  target.courses.splice(fromIndex, 1);
  return next;
}

export function selectCredits(plan: Plan, entryId: string, selection?: CourseEntry['ectsSelection']) {
  const next = copyPlan(plan);
  for (const semester of next.semesters) {
    const index = semester.courses.findIndex(entry => entry.entryId === entryId);
    if (index < 0) continue;
    const entry = { ...semester.courses[index] };
    if (selection) entry.ectsSelection = selection;
    else delete entry.ectsSelection;
    semester.courses[index] = entry;
    return next;
  }
  throw new Error('Missing plan entry');
}
