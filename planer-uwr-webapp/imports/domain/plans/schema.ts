import * as z from 'zod';

const uuid = z.string().refine(value =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value), 'Invalid UUID');
const name = z.string().min(1).max(512).refine(value => value.trim().length > 0);
export const MAX_ECTS = 100;
export const MAX_SEMESTERS = 30;
const semesterNumber = z.number().int().min(1).max(MAX_SEMESTERS);
const credits = z.number().min(0).max(MAX_ECTS).refine(value => Number.isFinite(value));
const sourceUid = z.string().refine(value => /^(ii-enrolment|uwr-usos):\S+$/.test(value));
const ectsSelection = z.union([
  z.object({ kind: z.literal('manual'), value: credits }).strict(),
  z.object({
    kind: z.literal('source'),
    value: credits,
    optionId: z.string().min(1),
    provenance: z.enum(['ii-enrolment', 'usos-html']),
  }).strict(),
]);

export const courseEntrySchema = z.object({
  entryId: uuid,
  courseUid: z.union([sourceUid, z.string().refine(value =>
    value.startsWith('manual:') && uuid.safeParse(value.slice(7)).success)]),
  editionUid: sourceUid.optional(),
  name,
  ectsSelection: ectsSelection.optional(),
}).strict().refine(entry => {
  const { courseUid, editionUid, ectsSelection: selection } = entry;
  if (courseUid.startsWith('manual:')) {
    return !editionUid && selection?.kind !== 'source';
  }
  const math = courseUid.startsWith('uwr-usos:');
  if (editionUid) {
    const externalId = courseUid.slice(courseUid.indexOf(':') + 1);
    const matches = math
      ? editionUid.startsWith(courseUid + ':')
      : ['offer', 'courses'].some(source => editionUid.startsWith('ii-enrolment:' + source + ':' + externalId + ':'));
    if (!matches || editionUid.endsWith(':')) return false;
  }
  if (selection?.kind !== 'source') return true;
  return !!editionUid && selection.provenance === (math ? 'usos-html' : 'ii-enrolment') &&
    selection.optionId === String(selection.value);
}, 'Inconsistent course, edition or ECTS option');

export const semesterSchema = z.object({
  semesterNumber,
  courses: z.array(courseEntrySchema),
}).strict();

const confirmationId = z.string().refine(value => value.trim().length > 0);
const manualConfirmation = z.object({
  programVersionId: confirmationId,
  cohort: z.number().int().min(1).max(9999),
  ruleId: confirmationId,
}).strict();

export const planSchema = z.object({
  _id: uuid,
  name: name.refine(value => value.length >= 4 && value.length <= 64),
  programVersionId: z.string().min(1).nullable(),
  manualConfirmations: z.array(manualConfirmation).optional(),
  semesters: z.array(semesterSchema).min(1).max(MAX_SEMESTERS),
}).strict().refine(plan => {
  const ids = new Set<string>();
  for (const [index, semester] of plan.semesters.entries()) {
    if (semester.semesterNumber !== index + 1) return false;
    for (const entry of semester.courses) {
      if (ids.has(entry.entryId)) return false;
      ids.add(entry.entryId);
    }
  }
  const confirmations = plan.manualConfirmations || [];
  const keys = confirmations.map(({ programVersionId, cohort, ruleId }) =>
    JSON.stringify([programVersionId, cohort, ruleId]));
  return new Set(keys).size === keys.length;
}, 'Duplicate entry ID, duplicate confirmation or invalid semester order');

export type Plan = z.infer<typeof planSchema>;
export type Semester = z.infer<typeof semesterSchema>;
export type CourseEntry = z.infer<typeof courseEntrySchema>;

export function createPlanData(id: string, title: string, semesterCount: number): Plan {
  const count = semesterNumber.parse(semesterCount);
  return planSchema.parse({
    _id: id,
    name: title.trim(),
    programVersionId: null,
    semesters: Array.from({ length: count }, (_, index) => ({ semesterNumber: index + 1, courses: [] })),
  });
}

export function manualEntry(id: string, title: string, value?: number): CourseEntry {
  return courseEntrySchema.parse({
    entryId: id,
    courseUid: 'manual:' + id,
    name: title.trim(),
    ...(value === undefined ? {} : { ectsSelection: { kind: 'manual', value } }),
  });
}

export function sourceEntry(
  entryId: string,
  course: { uid: string; name: string },
  editionUid?: string,
  option?: { id: string; value: number; provenance: 'ii-enrolment' | 'usos-html' },
): CourseEntry {
  return courseEntrySchema.parse({
    entryId, courseUid: course.uid, name: course.name,
    ...(editionUid ? { editionUid } : {}),
    ...(option ? { ectsSelection: {
      kind: 'source', value: option.value, optionId: option.id, provenance: option.provenance,
    } } : {}),
  });
}

export function isUnresolved(entry: CourseEntry, known: Set<string>) {
  return !entry.courseUid.startsWith('manual:') &&
    (!known.has(entry.courseUid) || (!!entry.editionUid && !known.has(entry.editionUid)));
}

export function summarizeEcts(semesters: Semester[]) {
  let total = 0;
  let missing = 0;
  for (const semester of semesters) {
    for (const entry of semester.courses) {
      if (entry.ectsSelection) total += entry.ectsSelection.value;
      else missing++;
    }
  }
  return { total, missing };
}
