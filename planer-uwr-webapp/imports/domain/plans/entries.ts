import { CourseEntry, Plan } from './schema';
import type { StudyProgramVersion } from '../programs/schema';

function manualRuleIds(plan: Plan, version: StudyProgramVersion, cohort: number) {
  if (plan.programVersionId !== version.id || !version.cohortStartYears.includes(cohort)) return new Set<string>();
  return new Set(version.rules.filter(rule =>
    rule.kind === 'manual-module' && rule.appliesToCohorts.includes(cohort)).map(rule => rule.id));
}

export function setManualConfirmation(
  plan: Plan, version: StudyProgramVersion, cohort: number, ruleId: string, confirmed: boolean,
) {
  if (!manualRuleIds(plan, version, cohort).has(ruleId)) return;
  const manualConfirmations = [...(plan.manualConfirmations || [])];
  const index = manualConfirmations.findIndex(item =>
    item.programVersionId === version.id && item.cohort === cohort && item.ruleId === ruleId);
  if (confirmed === (index >= 0)) return plan;
  if (confirmed) manualConfirmations.push({ programVersionId: version.id, cohort, ruleId });
  else manualConfirmations.splice(index, 1);
  return { ...plan, manualConfirmations };
}

export function manualDecisionsFor(plan: Plan, version: StudyProgramVersion, cohort: number) {
  const allowed = manualRuleIds(plan, version, cohort);
  const decisions = Object.fromEntries((plan.manualConfirmations || [])
    .filter(item => item.programVersionId === version.id && item.cohort === cohort && allowed.has(item.ruleId))
    .map(item => [item.ruleId, true]));
  return { planId: plan._id, programVersionId: version.id, cohort, decisions };
}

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
