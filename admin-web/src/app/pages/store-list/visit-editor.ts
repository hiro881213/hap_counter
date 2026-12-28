import { formatDate } from '@angular/common';
import { computed, signal, type WritableSignal } from '@angular/core';
import type { BbsPost } from './store-record';

type Visit = BbsPost['visits'][number];
type Counts = Omit<Visit, 'visitDate'>;

const emptyCounts: Counts = { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 };

interface VisitEditorOptions {
  /** 登録済みの来店情報が複数あるとき、最初に表示する来店年月日 */
  readonly preferredDate?: string;
  /** 来店情報がないときと、入力を取り消したときの来店年月日 */
  readonly defaultDate?: Date | null;
}

/** APIの日付（YYYY-MM-DD）を、日付の入力欄で使うその日の0:00に変換する。 */
export const toDate = (date: string) => new Date(`${date}T00:00:00`);

export class VisitEditor {
  readonly state = signal<'idle' | 'saving' | 'failed'>('idle');
  readonly saving = computed(() => this.state() === 'saving');
  readonly date: WritableSignal<Date | null>;
  readonly counts = signal<Counts>(emptyCounts);
  /** 来店年月日と、男性・女性・不明のいずれかの人数を入力しているか。 */
  readonly filled = computed(() => {
    const { maleCount, femaleCount, unknownGenderCount } = this.counts();
    return !!this.date() && maleCount + femaleCount + unknownGenderCount > 0;
  });
  private readonly defaultDate: Date | null;
  private readonly saved = new Map<string, Visit>();

  constructor(visits: Visit[] = [], { preferredDate, defaultDate = null }: VisitEditorOptions = {}) {
    this.defaultDate = defaultDate;
    this.date = signal(defaultDate);
    for (const visit of visits) this.saved.set(visit.visitDate, visit);
    const initial = visits.find(visit => visit.visitDate === preferredDate) ?? visits[0];
    if (initial) this.select(toDate(initial.visitDate));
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

  /** 来店年月日を初期値に、人数を0に戻す。 */
  reset(): void {
    this.date.set(this.defaultDate);
    this.counts.set(emptyCounts);
    this.state.set('idle');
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
    this.state.set('idle');
  }
}
