import type { AcademicTerm, CatalogCourse, CatalogProvider, CourseEdition } from './schema';

type SourceCredits = {
  sourceScope: 'course' | 'edition';
  sourceStatus: 'not-reported' | 'reported' | 'unparsed';
  provenance: 'usos-html' | 'ii-enrolment';
  options: { id: string; value: number; rawLabel: string }[];
  rawValue: string | null;
  sourceUrl: string | null;
};

type MathTerm = {
  periodRaw: string | null;
  hoursRaw: string | null;
  assessmentRaw: string | null;
};

type InformaticsDetails = {
  sourceUrl: string;
  exam: boolean | null;
  description: string | null;
  hours: string[] | null;
  status?: string | null;
};

export type CatalogRecord = { uid: string; externalId: string } & (
  | { kind: 'course'; data: CatalogCourse; metadata?: { description: string | null } }
  | { kind: 'term'; data: AcademicTerm }
  | {
    kind: 'edition';
    data: CourseEdition;
    ects: SourceCredits;
    metadata: InformaticsDetails | MathTerm;
    classification?: { courseType: number; tags: number[]; effects: number[] };
  }
);

export interface CatalogRow {
  uid: string;
  course: CatalogCourse;
  term: string;
  period: string | null;
  description: string | null;
  hours: string | null;
  assessment: string | null;
  exam: boolean | null;
  status: string | null;
  sourceUrl: string | null;
  courseType?: number;
  tags: number[];
  discipline?: 'mathematics' | 'computer-science';
  ects: SourceCredits;
}

const polish = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' });
const normalized = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

// Only explicit II source labels, never an ISIM classification inferred from the unit.
function disciplineFor(courseType?: number): CatalogRow['discipline'] {
  if (courseType === 43) return 'mathematics';
  if (courseType !== undefined && [5, 6, 7, 38, 39].includes(courseType)) return 'computer-science';
  return undefined;
}

export function catalogRows(records: CatalogRecord[]): CatalogRow[] {
  const courses = new Map<string, Extract<CatalogRecord, { kind: 'course' }>>();
  const terms = new Map<string, string>();
  for (const record of records) {
    if (record.kind === 'course') courses.set(record.uid, record);
    if (record.kind === 'term') terms.set(record.uid, record.data.name);
  }
  const rows: CatalogRow[] = [];
  for (const record of records) {
    if (record.kind !== 'edition') continue;
    const course = courses.get(record.data.courseUid);
    if (!course) continue;
    const { metadata, data } = record;
    const term = (data.academicTermUid && terms.get(data.academicTermUid)) || data.termLabel || 'Nieznany termin';
    const common = { tags: record.classification?.tags || [], uid: record.uid, course: course.data, term, ects: record.ects };
    if ('assessmentRaw' in metadata) {
      const assessment = metadata.assessmentRaw;
      const exam = assessment?.startsWith('Przedmiot - Egzamin') ? true :
        assessment?.startsWith('Przedmiot - Zaliczenie') ? false : null;
      rows.push({
        ...common, period: metadata.periodRaw, hours: metadata.hoursRaw, assessment, exam,
        description: course.metadata?.description || null, status: null, sourceUrl: course.data.sourceUrl,
      });
    } else {
      rows.push({
        ...common, period: null, hours: metadata.hours?.join(', ') || null, assessment: null,
        exam: metadata.exam, description: metadata.description, status: metadata.status || null,
        courseType: record.classification?.courseType, discipline: disciplineFor(record.classification?.courseType),
        sourceUrl: new URL(metadata.sourceUrl, 'https://zapisy.ii.uni.wroc.pl').href,
      });
    }
  }
  return rows.sort((a, b) => polish.compare(a.course.name, b.course.name) ||
    polish.compare(b.period || '', a.period || '') || polish.compare(a.term, b.term));
}

export function termsFor(rows: CatalogRow[]) {
  const dates = new Map<string, string>();
  for (const row of rows) {
    const start = row.period?.slice(0, 10) || '';
    if (!dates.has(row.term) || start > dates.get(row.term)!) dates.set(row.term, start);
  }
  return Array.from(dates.keys()).sort((a, b) =>
    polish.compare(dates.get(b)!, dates.get(a)!) || polish.compare(a, b));
}

export interface CatalogFilter {
  query?: string;
  provider?: CatalogProvider;
  term?: string;
  courseType?: number;
  tag?: number;
  discipline?: CatalogRow['discipline'] | 'unknown';
  exam?: boolean;
  credits?: number;
}

export function filterRows(rows: CatalogRow[], filter: CatalogFilter) {
  const query = normalized(filter.query?.trim() || '');
  return rows.filter(row =>
    (!filter.provider || row.course.provider === filter.provider) &&
    (!filter.term || row.term === filter.term) &&
    (filter.tag === undefined || row.tags.includes(filter.tag)) &&
    (!filter.discipline || (row.discipline || 'unknown') === filter.discipline) &&
    (filter.exam === undefined || row.exam === filter.exam) &&
    (filter.courseType === undefined || row.courseType === filter.courseType) &&
    (filter.credits === undefined || row.ects.options.some(option => option.value === filter.credits)) &&
    (!query || normalized(row.course.name + ' ' + row.course.externalId).includes(query)));
}
