import * as z from 'zod';
import { isUnresolved, Plan, planSchema } from './schema';

export const STORAGE_KEY = 'planer-uwr:plans:v2';

const plansSchema = z.array(planSchema).refine(plans =>
  new Set(plans.map(plan => plan._id)).size === plans.length, 'Duplicate plan ID');

const exportSchema = z.object({
  format: z.literal('planer-uwr'),
  schemaVersion: z.literal(2),
  exportedAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
  plans: plansSchema,
}).strict();

export class PlanStorage {
  private loaded: string | null | undefined;

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>) {}

  load() {
    this.loaded = undefined;
    const raw = this.storage.getItem(STORAGE_KEY);
    const plans = raw === null ? [] : plansSchema.parse(JSON.parse(raw));
    this.loaded = raw;
    return plans;
  }

  save(plans: Plan[]) {
    if (this.loaded === undefined) throw new Error('Storage has not been loaded');
    if (this.storage.getItem(STORAGE_KEY) !== this.loaded) throw new Error('Plans changed in another tab');
    const data = JSON.stringify(plansSchema.parse(plans));
    this.storage.setItem(STORAGE_KEY, data);
    this.loaded = data;
  }
}

export function exportPlans(plans: Plan[]) {
  return JSON.stringify({
    format: 'planer-uwr', schemaVersion: 2, exportedAt: new Date().toISOString(),
    plans: plansSchema.parse(plans),
  }, null, 2);
}

export function importPlans(contents: string, current: Plan[], knownUids = new Set<string>()) {
  const incoming = exportSchema.parse(JSON.parse(contents)).plans;
  const plans = plansSchema.parse(current);
  const existing = new Map(plans.map(plan => [plan._id, plan]));
  const unresolved = new Set<string>();
  let duplicates = 0;
  let conflicts = 0;
  for (const plan of incoming) {
    const previous = existing.get(plan._id);
    if (previous) {
      if (JSON.stringify(previous) === JSON.stringify(plan)) duplicates++;
      else conflicts++;
      continue;
    }
    plans.push(plan);
    for (const semester of plan.semesters) {
      for (const entry of semester.courses) {
        if (isUnresolved(entry, knownUids)) {
          unresolved.add(entry.courseUid);
        }
      }
    }
  }
  return { plans, added: plans.length - current.length, duplicates, conflicts, unresolved: Array.from(unresolved) };
}
