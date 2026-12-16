import { formatDate } from '@angular/common';
import { computed, signal } from '@angular/core';
import type { BbsPost } from './store-record';

type Visit = BbsPost['visits'][number];
type Counts = Omit<Visit, 'visitDate'>;

export class VisitEditor {
  readonly state = signal<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  readonly saving = computed(() => this.state() === 'saving');
  readonly date = signal<Date | null>(null);
  readonly counts = signal<Counts>({ maleCount: 0, femaleCount: 0, unknownGenderCount: 0 });
  private readonly saved = new Map<string, Visit>();

  constructor(visits: Visit[] = []) {
    for (const visit of visits) this.saved.set(visit.visitDate, visit);
    if (visits.length) this.select(new Date(visits[0].visitDate + 'T00:00:00'));
  }

  select(date: Date | null): void {
    this.date.set(date);
    this.state.set('idle');
    const key = this.dateKey();
    const visit = key && this.saved.get(key);
    if (visit) {
      this.counts.set({
        maleCount: visit.maleCount,
        femaleCount: visit.femaleCount,
        unknownGenderCount: visit.unknownGenderCount,
      });
    }
  }

  change(key: keyof Counts, delta: number): void {
    this.state.set('idle');
    this.counts.update(counts => ({ ...counts, [key]: Math.max(0, counts[key] + delta) }));
  }

  private readonly dateKey = computed(() => {
    const date = this.date();
    return date ? formatDate(date, 'yyyy-MM-dd', 'en-US') : null;
  });

  value(): Visit | null {
    const visitDate = this.dateKey();
    return visitDate ? { visitDate, ...this.counts() } : null;
  }

  markSaved(visit: Visit): void {
    if (!this.saved.has(visit.visitDate)) {
      const latest = [...this.saved.keys()].sort().at(-1);
      if (latest) this.saved.delete(latest);
    }
    this.saved.set(visit.visitDate, visit);
    this.state.set('saved');
  }
}
