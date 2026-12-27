import {
  classificationSchema, hasSource, programVersionSchema, studyProgramSchema,
} from './schema';
import isim from './data/isim/program.json';
import isimRules from './data/isim/rules-v1.json';
import isimClasses from './data/isim/classification.json';
import engineering from './data/informatyka-inzynierska/program.json';
import engineeringRules from './data/informatyka-inzynierska/rules-v1.json';
import engineeringClasses from './data/informatyka-inzynierska/classification.json';

function loadDraft(metadata: unknown, rules: unknown, mapping: object[]) {
  const program = studyProgramSchema.parse(metadata);
  const version = programVersionSchema.parse(rules);
  if (version.programId !== program.id || version.status !== 'draft') {
    throw new Error('Expected a draft for ' + program.id);
  }
  for (const rule of version.rules) {
    const limit = rule.kind === 'required-course' ? rule.maxSemester :
      rule.kind === 'ects-total-min' ? rule.throughSemester : undefined;
    if (limit !== undefined && limit > program.durationSemesters) {
      throw new Error('Semester outside program duration: ' + rule.id);
    }
  }
  const classifications = mapping.map(item =>
    classificationSchema.parse({ ...item, programVersionId: version.id }));
  const ids = new Set<string>();
  for (const item of classifications) {
    if (ids.has(item.courseUid) || !hasSource(version.sourceDocuments, item.sourceReference)) {
      throw new Error('Invalid classification: ' + item.courseUid);
    }
    ids.add(item.courseUid);
  }
  return { program, version, classifications };
}

export const programDrafts = [
  loadDraft(isim, isimRules, isimClasses),
  loadDraft(engineering, engineeringRules, engineeringClasses),
];
