import { createHash } from 'crypto';
import * as z from 'zod';
import { CatalogSnapshot, parseCatalogSnapshot } from '../../imports/domain/catalog';

const text = z.string().min(1);
const count = z.number().int().nonnegative();
const requests = z.array(z.object({
  url: text,
  httpStatus: z.literal(200),
  error: z.null(),
}));
const unit = {
  unitCode: z.literal('2812'),
  unitName: z.literal('Instytut Matematyczny'),
};
const imSchema = z.object({
  ingestion: z.object({
    ...unit,
    declaredListingCount: count,
    uniqueListingCount: count,
    listingCountMatchesDeclared: z.literal(true),
    listingCompleteness: z.enum(['unknown', 'complete']),
    detailCompleteness: z.literal('complete'),
    detailsFetched: count,
    listingRequests: requests,
    detailRequests: requests,
    listTerminalPageReached: z.literal(true),
    errors: z.array(z.string()),
  }),
  sourceMetadata: z.array(z.object({
    ...unit,
    courseUid: text,
    detailsFetched: z.literal(true),
    description: z.string().nullable(),
    ectsRaw: z.string().nullable(),
    termMetadata: z.array(z.object({
      termLabel: text,
      hoursRaw: z.string().nullable(),
      periodRaw: z.string().nullable(),
      assessmentRaw: z.string().nullable(),
    })),
  })),
});
const iiIdentity = { editionUid: text, source: z.enum(['courses', 'offer']) };
const iiSchema = z.object({
  localClassifications: z.array(z.object({
    ...iiIdentity,
    courseType: z.number().int(),
    recommendedForFirstYear: z.boolean(),
    effects: z.array(z.number().int()),
    tags: z.array(z.number().int()),
  })),
  legacyMetadata: z.array(z.object({
    ...iiIdentity,
    sourceUrl: z.string(),
    owner: z.number().int().nullable(),
    hours: z.array(z.string()).nullable(),
    exam: z.boolean().nullable(),
    description: z.string().nullable(),
    status: z.enum(['IN_VOTE', 'IN_OFFER', 'WITHDRAWN']).nullable().optional(),
    isOwnerActive: z.boolean().nullable().optional(),
  })),
});

function requireValid(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function indexBy<T>(items: T[], key: (item: T) => string, expected: number) {
  const index = new Map(items.map(item => [key(item), item]));
  requireValid(index.size === items.length && index.size === expected, 'Missing or duplicate metadata');
  return index;
}

function sourceEcts(rawValue: string | null, sourceUrl: string | null, sourceScope: 'course' | 'edition') {
  const missing = !rawValue || rawValue === '(brak)';
  const match = rawValue?.match(/^(\d+(?:[.,]\d+)?(?:\s+LUB\s+\d+(?:[.,]\d+)?)*)(?:\s+\((?:w zależności od programu|zmienne w czasie)\))?$/);
  const options = match ? match[1].split(/\s+LUB\s+/).map(rawLabel => {
    const value = Number(rawLabel.replace(',', '.'));
    requireValid(Number.isFinite(value), 'Invalid ECTS');
    return { id: String(value), rawLabel, value };
  }) : [];
  return {
    rawValue, sourceUrl, sourceScope, options,
    sourceStatus: missing ? 'not-reported' : match ? 'reported' : 'unparsed',
    provenance: sourceScope === 'course' ? 'usos-html' : 'ii-enrolment',
  };
}

type RecordData = {
  uid: string;
  externalId: string;
  kind: 'course' | 'edition' | 'term';
  data: object;
  metadata?: object;
  classification?: object;
  ects?: ReturnType<typeof sourceEcts>;
};

function usosUrl(value: string) {
  const url = new URL(value);
  requireValid(url.origin === 'https://usosweb.uwr.edu.pl' && !url.username && !url.password, 'Invalid USOS URL');
  return url.searchParams;
}

function mathRecords(snapshot: CatalogSnapshot, input: unknown): RecordData[] {
  const { ingestion, sourceMetadata } = imSchema.parse(input);
  const { courses, courseEditions, manifest } = snapshot;
  const total = courses.length;
  requireValid(ingestion.errors.length === 0 && ingestion.listingCompleteness === manifest.completeness &&
    ingestion.declaredListingCount === total && ingestion.uniqueListingCount === total &&
    ingestion.detailsFetched === total && ingestion.detailRequests.length === total &&
    ingestion.listingRequests.length > 0, 'Incomplete USOS evidence');
  const pages = new Set(ingestion.listingRequests.map(request => request.url));
  requireValid(pages.size === ingestion.listingRequests.length, 'Duplicate listing requests');
  for (const request of ingestion.listingRequests) {
    const query = usosUrl(request.url);
    requireValid(query.get('_action') === 'katalog2/przedmioty/szukajPrzedmiotu' &&
      query.get('jed_org_kod') === '2812' && query.get('method') === 'faculty_organized', 'Invalid unit listing');
  }
  const details = new Set(ingestion.detailRequests.map(request => request.url));
  requireValid(details.size === total, 'Duplicate detail requests');
  const sources = indexBy(sourceMetadata, item => item.courseUid, total);
  const editions = indexBy(courseEditions, item => JSON.stringify([item.courseUid, item.termLabel]), courseEditions.length);
  const records: RecordData[] = [];
  for (const course of courses) {
    const source = sources.get(course.uid);
    if (!source || !course.sourceUrl || !details.delete(course.sourceUrl)) {
      throw new Error('Missing USOS detail evidence');
    }
    const query = usosUrl(course.sourceUrl);
    requireValid(query.get('_action') === 'katalog2/przedmioty/pokazPrzedmiot' &&
      query.get('prz_kod') === course.externalId, 'Invalid detail URL');
    const { termMetadata, ...metadata } = source;
    requireValid(termMetadata.length > 0, 'Missing USOS editions');
    records.push({ uid: course.uid, externalId: course.externalId, kind: 'course', data: course, metadata });
    for (const term of termMetadata) {
      const key = JSON.stringify([course.uid, term.termLabel]);
      const edition = editions.get(key);
      if (!edition || edition.ects.status !== 'unknown' ||
          edition.externalId !== course.externalId + ':' + encodeURIComponent(term.termLabel)) throw new Error('Invalid USOS edition');
      editions.delete(key);
      records.push({
        uid: edition.uid, externalId: edition.externalId, kind: 'edition', data: edition,
        metadata: term, ects: sourceEcts(metadata.ectsRaw, course.sourceUrl, 'course'),
      });
    }
  }
  requireValid(editions.size === 0, 'Missing term metadata');
  return records;
}

function informaticsRecords(snapshot: CatalogSnapshot, input: unknown): RecordData[] {
  const { localClassifications, legacyMetadata } = iiSchema.parse(input);
  const { courses, courseEditions } = snapshot;
  const classifications = indexBy(localClassifications, item => item.editionUid, courseEditions.length);
  const metadata = indexBy(legacyMetadata, item => item.editionUid, courseEditions.length);
  const records: RecordData[] = courses.map(course => ({
    uid: course.uid, externalId: course.externalId, kind: 'course', data: course,
  }));
  const used = new Set<string>();
  const courseIds = new Map(courses.map(course => [course.uid, course.externalId]));
  const sourceUrls = new Set<string>();
  for (const edition of courseEditions) {
    const fields = metadata.get(edition.uid);
    const classification = classifications.get(edition.uid);
    if (!fields || !classification || fields.source !== classification.source ||
        !edition.termLabel || edition.externalId !== [
          fields.source, courseIds.get(edition.courseUid), encodeURIComponent(edition.termLabel),
        ].join(':')) {
      throw new Error('Invalid Informatics edition metadata');
    }
    const path = fields.sourceUrl;
    requireValid(path.startsWith('/' + fields.source + '/') &&
      !/[\\\s]/.test(path) && new URL(path, 'https://zapisy.ii.uni.wroc.pl').pathname.startsWith('/' + fields.source + '/'),
      'Invalid Informatics URL');
    if (fields.source === 'offer') {
      requireValid(!!fields.status && ['l', 'z', 'u'].includes(edition.termLabel), 'Invalid offer metadata');
    } else {
      requireValid(fields.status === undefined && fields.isOwnerActive === undefined, 'Unexpected offer metadata');
    }
    sourceUrls.add(JSON.stringify([edition.courseUid, path]));
    used.add(edition.courseUid);
    records.push({
      uid: edition.uid, externalId: edition.externalId, kind: 'edition', data: edition,
      metadata: fields, classification,
      ects: sourceEcts(edition.ects.value === null ? null : String(edition.ects.value), fields.sourceUrl, 'edition'),
    });
  }
  requireValid(used.size === courses.length && courses.every(course =>
    sourceUrls.has(JSON.stringify([course.uid, course.sourceUrl]))), 'Missing Informatics editions or source URLs');
  return records;
}

export function digest(value: object) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function prepareCatalog(input: unknown) {
  const snapshot = parseCatalogSnapshot((input as { snapshot: unknown }).snapshot);
  const { manifest, courses, academicTerms } = snapshot;
  requireValid(manifest.completeness !== 'partial' && !manifest.errors.length && courses.length > 0 &&
    Number.isFinite(Date.parse(manifest.observedAt)), 'Invalid or partial manifest');
  const records = manifest.provider === 'uwr-usos' ? mathRecords(snapshot, input) : informaticsRecords(snapshot, input);
  for (const term of academicTerms) {
    records.push({ uid: term.uid, externalId: term.externalId, kind: 'term', data: term });
  }
  records.sort((a, b) => a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
  const { provider, completeness, snapshotId } = manifest;
  const evidence = provider === 'uwr-usos' ? imSchema.parse(input).ingestion : null;
  const content = { provider, completeness, snapshotId, evidence, records } as const;
  const revision = digest(content);
  return { ...content, revision };
}

export type PreparedCatalog = ReturnType<typeof prepareCatalog>;
