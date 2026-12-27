import * as z from 'zod';
import { semesterSchema } from '../plans/schema';

const text = z.string().min(1).refine(value => value.trim().length > 0);
const uid = z.string().refine(value => /^(ii-enrolment|uwr-usos|manual):\S+$/.test(value));
const year = z.number().int().min(1).max(9999);
const date = z.string().refine(value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value);
const credits = z.number().nonnegative().refine(Number.isFinite);
const count = z.number().int().nonnegative().refine(Number.isSafeInteger);
const distinct = <T>(values: T[]) => new Set(values).size === values.length;
const courseUids = z.array(uid).min(1).refine(distinct);
const cohorts = z.array(year).min(1).refine(distinct);

export const studyProgramSchema = z.object({
  id: text, name: text, degreeLevel: text, durationSemesters: z.number().int().positive(),
}).strict();

export const classificationSchema = z.object({
  programVersionId: text, courseUid: uid, categories: z.array(text).refine(distinct),
  variants: z.array(text).refine(distinct).optional(),
  sourceReference: text, verifiedBy: text.optional(), verifiedAt: text.optional(), notes: text.optional(),
}).strict();

const base = z.object({
  id: text, title: text, description: text, severity: z.enum(['required', 'advisory']),
  sourceReference: text, appliesToCohorts: cohorts, groupId: text.optional(),
}).strict();
const scope = { category: text.optional(), courseUids: courseUids.optional() };

export const requirementSchema = z.union([
  base.extend({
    kind: z.literal('required-course'), courseUid: uid, equivalents: courseUids.optional(),
    maxSemester: semesterSchema.shape.semesterNumber.optional(),
  }),
  base.extend({
    kind: z.literal('prerequisite'), requiredCourseUid: uid, targetCourseUid: uid,
    equivalents: courseUids.optional(),
  }),
  base.extend({ kind: z.literal('one-of'), courseUids }),
  base.extend({ kind: z.literal('course-count-min'), ...scope, minimum: count }),
  base.extend({ kind: z.literal('ects-min'), ...scope, minimum: credits }),
  base.extend({ kind: z.literal('exam-ects-min'), ...scope, minimum: credits }),
  base.extend({ kind: z.literal('variant-count-max'), ...scope, variant: text, maximum: count }),
  base.extend({
    kind: z.literal('ects-total-min'), minimum: credits,
    throughSemester: semesterSchema.shape.semesterNumber.optional(),
  }),
  base.extend({ kind: z.literal('manual-module') }),
]).refine(rule => {
  if (rule.kind === 'required-course') return !rule.equivalents?.includes(rule.courseUid);
  if (rule.kind === 'prerequisite') {
    return distinct([rule.requiredCourseUid, rule.targetCourseUid, ...(rule.equivalents || [])]);
  }
  if (rule.kind === 'course-count-min' || rule.kind === 'ects-min' || rule.kind === 'exam-ects-min') {
    return !!rule.category || !!rule.courseUids;
  }
  return true;
}, 'Invalid rule scope or self-dependency');

const document = z.object({
  id: text, title: text, url: text, date, version: text, verified: z.boolean(),
  pages: z.array(text).optional(),
}).strict();

export function hasSource(documents: { id: string }[], reference: string) {
  return documents.some(doc => reference.startsWith(doc.id + ':') &&
    reference.slice(doc.id.length + 1).trim().length > 0);
}

// A cycle is impossible to schedule only when all its edges apply to the same cohort.
function hasCycle(rules: Requirement[], cohort: number) {
  const edges = new Map<string, string[]>();
  const incoming = new Map<string, number>();
  for (const rule of rules) {
    if (rule.kind !== 'prerequisite' || !rule.appliesToCohorts.includes(cohort)) continue;
    const to = rule.targetCourseUid;
    for (const from of [rule.requiredCourseUid, ...(rule.equivalents || [])]) {
      const targets = edges.get(from) || [];
      targets.push(to);
      edges.set(from, targets);
      if (!incoming.has(from)) incoming.set(from, 0);
      incoming.set(to, (incoming.get(to) || 0) + 1);
    }
  }
  const queue = Array.from(incoming.keys()).filter(uid => incoming.get(uid) === 0);
  for (let i = 0; i < queue.length; i++) {
    for (const target of edges.get(queue[i]) || []) {
      const remaining = incoming.get(target)! - 1;
      incoming.set(target, remaining);
      if (remaining === 0) queue.push(target);
    }
  }
  return queue.length !== incoming.size;
}

export const programVersionSchema = z.object({
  id: text, programId: text, validFrom: date, validTo: date.optional(), cohortStartYears: cohorts,
  rules: z.array(requirementSchema).min(1), sourceDocuments: z.array(document).min(1),
  status: z.enum(['draft', 'verified', 'retired']),
}).strict().refine(version => {
  const { rules, sourceDocuments, cohortStartYears } = version;
  if (version.validTo && version.validTo < version.validFrom) return false;
  if (!distinct(rules.map(rule => rule.id)) || !distinct(sourceDocuments.map(doc => doc.id))) return false;
  if (version.status === 'verified' && sourceDocuments.some(doc => !doc.verified)) return false;
  if (!cohortStartYears.every(cohort => rules.some(rule =>
    rule.severity === 'required' && rule.appliesToCohorts.includes(cohort)))) return false;
  if (cohortStartYears.some(cohort => hasCycle(rules, cohort))) return false;
  return rules.every(rule => rule.appliesToCohorts.every(cohort => cohortStartYears.includes(cohort)) &&
    hasSource(sourceDocuments, rule.sourceReference));
}, 'Invalid version, cohort, document reference or prerequisite cycle');

export type StudyProgram = z.infer<typeof studyProgramSchema>;
export type StudyProgramVersion = z.infer<typeof programVersionSchema>;
export type ProgramCourseClassification = z.infer<typeof classificationSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type RequirementStatus = 'fulfilled' | 'not-fulfilled' | 'unknown' | 'manual-review' | 'not-applicable';

export interface RequirementResult {
  requirementId: string;
  status: RequirementStatus;
  deadline?: {
    courseUid: string;
    maxSemester: number;
    firstSemester: number | null;
  };
  prerequisite?: {
    requiredCourseUid: string;
    targetCourseUid: string;
    requiredSemesters: number[];
    targetSemesters: number[];
    violatingSemesters: number[];
  };
  actual?: number;
  expected?: number;
  contributingCourseUids: string[];
  missingData: string[];
  explanation: string;
  sourceReference: string;
}
