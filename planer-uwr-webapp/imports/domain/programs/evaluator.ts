import { CourseEntry, Plan, planSchema } from '../plans/schema';
import {
  classificationSchema, hasSource, ProgramCourseClassification, programVersionSchema, Requirement,
  RequirementResult, RequirementStatus, StudyProgramVersion,
} from './schema';

export interface EvaluationInput {
  plan: Plan;
  version: StudyProgramVersion;
  cohort: number;
  classifications: ProgramCourseClassification[];
  exams?: Record<string, boolean | null>;
  manualDecisions?: {
    planId: string;
    programVersionId: string;
    cohort: number;
    decisions: Record<string, boolean>;
  };
}

type PlannedEntry = CourseEntry & { semesterNumber: number };

interface Context {
  courses: Map<string, PlannedEntry[]>;
  classifications: Map<string, ProgramCourseClassification>;
  exams: Record<string, boolean | null>;
  manualDecisions: Record<string, boolean>;
}

function lookup<T>(values: Record<string, T>, key: string) {
  return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
}

// Use a shared decimal scale for the comparison, including numbers in exponential notation.
function compareCredits(values: number[], minimum: number) {
  const decimals = [minimum, ...values].map(value => {
    const [digits, exponent = '0'] = String(value).split('e');
    const [whole, fraction = ''] = digits.split('.');
    return { digits: whole + fraction, places: fraction.length - Number(exponent) };
  });
  const scale = decimals.reduce((max, value) => Math.max(max, value.places), 0);
  const [threshold, ...credits] = decimals.map(value =>
    BigInt(value.digits + '0'.repeat(scale - value.places)));
  const sum = credits.reduce((total, value) => total + value, BigInt(0));
  return { actual: Number(sum.toString() + 'e-' + scale), passed: sum >= threshold };
}

function evaluateRule(rule: Requirement, context: Context): RequirementResult {
  const contributingCourseUids: string[] = [];
  const missingData: string[] = [];
  const result = (status: RequirementStatus, explanation: string, actual?: number, expected?: number) => ({
    requirementId: rule.id, status, explanation, actual, expected, contributingCourseUids,
    missingData, sourceReference: rule.sourceReference,
  });

  if (rule.kind === 'prerequisite') {
    const { targetCourseUid } = rule;
    const semesters = (uid: string) => (context.courses.get(uid) || []).map(entry => entry.semesterNumber);
    const requiredCourseUid = earliestCourse(context, rule.requiredCourseUid, rule.equivalents);
    const requiredSemesters = semesters(requiredCourseUid);
    const targetSemesters = semesters(targetCourseUid);
    // Entries are collected in validated semester order. The earliest A is sufficient.
    const first = requiredSemesters[0];
    const violatingSemesters = targetSemesters.filter(term => first === undefined || term <= first);
    const prerequisite = { requiredCourseUid, targetCourseUid, requiredSemesters, targetSemesters, violatingSemesters };
    if (!targetSemesters.length) {
      return { ...result('not-applicable', 'Przedmiot docelowy nie występuje w planie.'), prerequisite };
    }
    if (requiredSemesters.length) contributingCourseUids.push(requiredCourseUid);
    contributingCourseUids.push(targetCourseUid);
    if (violatingSemesters.length) {
      const reason = first === undefined ? 'Brakuje wcześniejszego przedmiotu w planie.' :
        'Pierwszy wymagany przedmiot jest w semestrze ' + first + '.';
      return { ...result('not-fulfilled', reason + ' Naruszenie w semestrach: ' + violatingSemesters.join(', ') + '.'), prerequisite };
    }
    return { ...result('fulfilled', 'Wymagany przedmiot jest w semestrze ' + first +
      ', przed każdym wystąpieniem przedmiotu docelowego.'), prerequisite };
  }

  if (rule.kind === 'manual-module') {
    const decision = lookup(context.manualDecisions, rule.id);
    if (typeof decision !== 'boolean') return result('manual-review', 'Wymagana ręczna decyzja.');
    return result(decision ? 'fulfilled' : 'not-fulfilled', decision ? 'Potwierdzono ręcznie.' : 'Odrzucono ręcznie.');
  }

  if (rule.kind === 'required-course' && rule.maxSemester !== undefined) {
    const { maxSemester } = rule;
    const courseUid = earliestCourse(context, rule.courseUid, rule.equivalents);
    const firstSemester = context.courses.get(courseUid)?.[0].semesterNumber ?? null;
    const deadline = { courseUid, maxSemester, firstSemester };
    const limit = 'Wymagany termin: najpóźniej w semestrze ' + maxSemester + '.';
    if (firstSemester === null) {
      return { ...result('not-fulfilled', 'Brakuje przedmiotu w planie. ' + limit, 0, 1), deadline };
    }
    const scheduled = 'Pierwsze wystąpienie w semestrze ' + firstSemester + '. ';
    if (firstSemester > maxSemester) {
      return { ...result('not-fulfilled', 'Przedmiot zaplanowano za późno. ' + scheduled + limit, 0, 1), deadline };
    }
    contributingCourseUids.push(courseUid);
    return { ...result('fulfilled', scheduled + limit, 1, 1), deadline };
  }

  if (rule.kind === 'required-course' || rule.kind === 'one-of') {
    const candidates = rule.kind === 'required-course'
      ? [rule.courseUid, ...(rule.equivalents || [])] : rule.courseUids;
    contributingCourseUids.push(...candidates.filter(uid => context.courses.has(uid)));
    const found = contributingCourseUids.length > 0;
    return result(found ? 'fulfilled' : 'not-fulfilled',
      found ? 'W planie jest wymagany przedmiot.' : 'Brakuje wymaganego przedmiotu lub odpowiednika.',
      found ? 1 : 0, 1);
  }

  const credits: number[] = [];
  const isCreditRule = rule.kind === 'ects-min' || rule.kind === 'exam-ects-min' || rule.kind === 'ects-total-min';
  const scope = 'courseUids' in rule && rule.courseUids ? new Set(rule.courseUids) : undefined;
  const throughSemester = rule.kind === 'ects-total-min' ? rule.throughSemester : undefined;
  for (const [uid, planned] of context.courses) {
    if (scope && !scope.has(uid)) continue;
    const entries = throughSemester === undefined
      ? planned : planned.filter(entry => entry.semesterNumber <= throughSemester);
    if (!entries.length) continue;
    const classification = context.classifications.get(uid);
    if ('category' in rule && rule.category) {
      if (!classification) {
        missingData.push('classification:' + uid);
        continue;
      }
      if (!classification.categories.includes(rule.category)) continue;
    }
    if (rule.kind === 'variant-count-max') {
      if (!classification?.variants) {
        missingData.push('variant:' + uid);
        continue;
      }
      if (!classification.variants.includes(rule.variant)) continue;
    }
    if (rule.kind === 'exam-ects-min') {
      const flags = entries.map(entry => entry.editionUid ? lookup(context.exams, entry.editionUid) : undefined);
      if (flags.every(flag => flag === false)) continue;
      if (!flags.every(flag => flag === true)) {
        missingData.push('exam:' + uid);
        continue;
      }
    }
    if (isCreditRule) {
      const value = entries[0].ectsSelection?.value;
      if (value === undefined || entries.some(entry => entry.ectsSelection?.value !== value)) {
        missingData.push('ects:' + uid);
        continue;
      }
      credits.push(value);
    }
    contributingCourseUids.push(uid);
  }

  const expected = rule.kind === 'variant-count-max' ? rule.maximum : rule.minimum;
  const count = contributingCourseUids.length;
  const { actual, passed } = isCreditRule ? compareCredits(credits, expected) : {
    actual: count, passed: rule.kind === 'variant-count-max' ? count <= expected : count >= expected,
  };
  const limit = rule.kind === 'variant-count-max' ? 'maksimum' : 'minimum';
  const summary = (isCreditRule ? 'ECTS' : 'Przedmioty') + ': ' + actual + ' (' + limit + ' ' + expected + ').';
  if (missingData.length) return result('unknown', 'Wynik częściowy. ' + summary + ' Brakujące lub sprzeczne dane.', actual, expected);
  return result(passed ? 'fulfilled' : 'not-fulfilled', summary, actual, expected);
}

// A tie keeps the primary course. Report the actual course that satisfied the rule.
function earliestCourse(context: Context, primary: string, equivalents: string[] = []) {
  let selected = primary;
  for (const uid of equivalents) {
    const first = context.courses.get(uid)?.[0].semesterNumber;
    const current = context.courses.get(selected)?.[0].semesterNumber;
    if (first !== undefined && (current === undefined || first < current)) selected = uid;
  }
  return selected;
}

export function evaluateProgram(input: EvaluationInput) {
  const plan = planSchema.parse(input.plan);
  const version = programVersionSchema.parse(input.version);
  if (plan.programVersionId !== version.id || !version.cohortStartYears.includes(input.cohort)) {
    throw new Error('Plan version or cohort mismatch');
  }
  const classifications = new Map<string, ProgramCourseClassification>();
  for (const item of input.classifications) {
    const classification = classificationSchema.parse(item);
    if (classification.programVersionId !== version.id || classifications.has(classification.courseUid)) {
      throw new Error('Wrong version or duplicate classification');
    }
    if (!hasSource(version.sourceDocuments, classification.sourceReference)) {
      throw new Error('Unregistered classification source');
    }
    classifications.set(classification.courseUid, classification);
  }
  const courses = new Map<string, PlannedEntry[]>();
  for (const semester of plan.semesters) {
    for (const entry of semester.courses) {
      const existing = courses.get(entry.courseUid) || [];
      existing.push({ ...entry, semesterNumber: semester.semesterNumber });
      courses.set(entry.courseUid, existing);
    }
  }
  const approval = input.manualDecisions;
  if (approval && (approval.planId !== plan._id || approval.programVersionId !== version.id ||
      approval.cohort !== input.cohort)) throw new Error('Manual decisions belong to a different plan or version');
  const context = { courses, classifications, exams: input.exams || {}, manualDecisions: approval?.decisions || {} };
  const applicable = version.rules.filter(rule => rule.appliesToCohorts.includes(input.cohort));
  const results = applicable.map(rule => evaluateRule(rule, context));
  const required = results.filter((_, index) => applicable[index].severity === 'required' && results[index].status !== 'not-applicable');
  const status: RequirementStatus = !required.length ? 'unknown' :
    required.some(item => item.status === 'not-fulfilled') ? 'not-fulfilled' :
    required.some(item => item.status === 'unknown') ? 'unknown' :
    required.some(item => item.status === 'manual-review') ? 'manual-review' : 'fulfilled';
  return { programVersionId: version.id, programStatus: version.status, cohort: input.cohort, status, results };
}
