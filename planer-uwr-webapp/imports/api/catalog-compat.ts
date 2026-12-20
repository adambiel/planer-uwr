import type { Course } from './courses';
import {
  catalogCourseSchema,
  courseEditionSchema,
  sourceQualifiedUid,
} from '../domain/catalog';

/** Map the existing II catalog format without changing its storage contract. */
export const legacyCourseToCatalogRecords = (legacyCourse: Course) => {
  const provider = 'ii-enrolment' as const;
  const externalId = String(legacyCourse.id);
  const courseUid = sourceQualifiedUid(provider, externalId);
  const editionExternalId = `${legacyCourse.source}:${externalId}`;

  return {
    course: catalogCourseSchema.parse({
      uid: courseUid,
      provider,
      externalId,
      name: legacyCourse.name,
      sourceUrl: legacyCourse.url,
    }),
    edition: courseEditionSchema.parse({
      uid: sourceQualifiedUid(provider, editionExternalId),
      provider,
      externalId: editionExternalId,
      courseUid,
      academicTermUid: null,
      termLabel: legacyCourse.semester,
      ects: { status: 'reported', value: legacyCourse.ects },
    }),
  };
};
