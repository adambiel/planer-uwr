import * as z from 'zod';

export const catalogProviderSchema = z.enum(['ii-enrolment', 'uwr-usos']);

export const sourceIdSchema = z.string().min(1);

export const sourceQualifiedUidSchema = z.string().min(1);

export const ectsValueSchema = z.union([
  z.object({
    status: z.union([z.literal('reported'), z.literal('estimated')]),
    value: z.number().int().refine((value) => value >= 0),
  }),
  z.object({
    status: z.literal('unknown'),
    value: z.null(),
  }),
]);

const identitySchema = z.object({
  uid: sourceQualifiedUidSchema,
  provider: catalogProviderSchema,
  externalId: sourceIdSchema,
});

const hasQualifiedUid = (value: {
  uid: string;
  provider: CatalogProvider;
  externalId: string;
}) => value.uid === `${value.provider}:${value.externalId}`;

export const catalogCourseSchema = identitySchema.merge(z.object({
  name: z.string().min(1),
  sourceUrl: z.string().nullable(),
})).refine(hasQualifiedUid, 'uid must equal provider:externalId');

export const academicTermSchema = identitySchema.merge(z.object({
  name: z.string().min(1),
})).refine(hasQualifiedUid, 'uid must equal provider:externalId');

export const courseEditionSchema = identitySchema.merge(z.object({
  courseUid: sourceQualifiedUidSchema,
  academicTermUid: sourceQualifiedUidSchema.nullable(),
  termLabel: z.string().nullable(),
  ects: ectsValueSchema,
})).refine(hasQualifiedUid, 'uid must equal provider:externalId');

export const importManifestSchema = z.object({
  provider: catalogProviderSchema,
  snapshotId: z.string().min(1),
  observedAt: z.string().min(1),
  completeness: z.enum(['complete', 'partial', 'unknown']),
  recordCounts: z.object({
    courses: z.number().int().nonnegative(),
    courseEditions: z.number().int().nonnegative(),
    academicTerms: z.number().int().nonnegative(),
  }),
  errors: z.array(z.string()),
});

export const catalogSnapshotSchema = z.object({
  manifest: importManifestSchema,
  courses: z.array(catalogCourseSchema),
  courseEditions: z.array(courseEditionSchema),
  academicTerms: z.array(academicTermSchema),
});

export type CatalogProvider = z.infer<typeof catalogProviderSchema>;
export type EctsValue = z.infer<typeof ectsValueSchema>;
export type CatalogCourse = z.infer<typeof catalogCourseSchema>;
export type AcademicTerm = z.infer<typeof academicTermSchema>;
export type CourseEdition = z.infer<typeof courseEditionSchema>;
export type ImportManifest = z.infer<typeof importManifestSchema>;
export type CatalogSnapshot = z.infer<typeof catalogSnapshotSchema>;

export const sourceQualifiedUid = (
  provider: CatalogProvider,
  externalId: string,
): string => `${provider}:${sourceIdSchema.parse(externalId)}`;

/**
 * Parse the shape and verify references/counts before a snapshot is consumed.
 * This validates a snapshot only; persistence and atomic import are PR 006.
 */
export const parseCatalogSnapshot = (input: unknown): CatalogSnapshot => {
  const snapshot = catalogSnapshotSchema.parse(input);
  const { manifest, courses, courseEditions, academicTerms } = snapshot;

  if (
    manifest.recordCounts.courses !== courses.length ||
    manifest.recordCounts.courseEditions !== courseEditions.length ||
    manifest.recordCounts.academicTerms !== academicTerms.length
  ) {
    throw new Error('Manifest record counts do not match snapshot arrays.');
  }

  const allRecords = [...courses, ...courseEditions, ...academicTerms];
  if (allRecords.some((record) => record.provider !== manifest.provider)) {
    throw new Error('Every snapshot record must match the manifest provider.');
  }

  const allUids = allRecords.map((record) => record.uid);
  if (new Set(allUids).size !== allUids.length) {
    throw new Error('Snapshot record UIDs must be globally unique.');
  }

  const coursesByUid = new Map(courses.map((course) => [course.uid, course]));
  const termsByUid = new Set(academicTerms.map((term) => term.uid));
  courseEditions.forEach((edition) => {
    const course = coursesByUid.get(edition.courseUid);
    if (!course) {
      throw new Error(`Course edition references missing course ${edition.courseUid}.`);
    }
    if (course.provider !== edition.provider) {
      throw new Error(`Course edition provider differs from ${edition.courseUid}.`);
    }
    if (edition.academicTermUid && !termsByUid.has(edition.academicTermUid)) {
      throw new Error(`Course edition references missing term ${edition.academicTermUid}.`);
    }
  });

  return snapshot;
};
