import { formatDate } from '@angular/common';
import { computed, signal, type WritableSignal } from '@angular/core';
import type { BbsPost } from './store-record';

type Visit = BbsPost['visits'][number];
type Counts = Omit<Visit, 'visitDate'>;

const emptyCounts: Counts = { maleCount: 0, femaleCount: 0, unknownGenderCount: 0 };

const hasSameCounts = (a: Counts, b: Counts) =>
  a.maleCount === b.maleCount && a.femaleCount === b.femaleCount && a.unknownGenderCount === b.unknownGenderCount;

interface VisitEditorOptions {
  /** 登録済みの来店情報が複数あるとき、最初に表示する来店年月日 */
  readonly preferredDate?: string;
  /** 来店情報がないときの来店年月日 */
  readonly defaultDate?: Date | null;
}

/** APIの日付（YYYY-MM-DD）を、日付の入力欄で使うその日の0:00に変換する。 */
export const toDate = (date: string) => new Date(`${date}T00:00:00`);

const toDateKey = (date: Date | null) => (date ? formatDate(date, 'yyyy-MM-dd', 'en-US') : null);

export class VisitEditor {
  readonly state = signal<'idle' | 'saving' | 'failed'>('idle');
  readonly saving = computed(() => this.state() === 'saving');
  readonly date: WritableSignal<Date | null>;
  readonly counts = signal<Counts>(emptyCounts);
  /** 来店年月日と、男性・女性・不明のいずれかの人数を入力しているか。 */
  readonly filled = computed(() => !!this.date() && !hasSameCounts(this.counts(), emptyCounts));
  /** 登録済みの来店情報、または来店情報がないときの初期状態から変更しているか。 */
  readonly edited = computed(() => {
    const key = this.dateKey();
    const saved = this.saved();
    const visit = key && saved.get(key);
    if (visit) return !hasSameCounts(this.counts(), visit);
    return saved.size > 0 || key !== toDateKey(this.defaultDate) || !hasSameCounts(this.counts(), emptyCounts);
  });
  private readonly defaultDate: Date | null;
  private readonly saved: WritableSignal<ReadonlyMap<string, Visit>>;
  /** 入力を取り消したときに戻す、登録済みの来店年月日。来店情報がなければ null になる。 */
  private initialKey: string | null = null;

  constructor(visits: Visit[] = [], { preferredDate, defaultDate = null }: VisitEditorOptions = {}) {
    this.defaultDate = defaultDate;
    this.date = signal(defaultDate);
    this.saved = signal(new Map(visits.map(visit => [visit.visitDate, visit])));
    const initial = visits.find(visit => visit.visitDate === preferredDate) ?? visits[0];
    if (initial) {
      this.initialKey = initial.visitDate;
      this.select(toDate(initial.visitDate));
    }
  }

  select(date: Date | null): void {
    this.date.set(date);
    this.state.set('idle');
    const key = this.dateKey();
    const visit = key && this.saved().get(key);
    if (visit) {
      this.counts.set({
        maleCount: visit.maleCount,
        femaleCount: visit.femaleCount,
        unknownGenderCount: visit.unknownGenderCount,
      });
    }
  }

  /** 登録済みの来店情報に戻す。来店情報がなければ、来店年月日を初期値に、人数を0に戻す。 */
  reset(): void {
    this.counts.set(emptyCounts);
    this.select(this.initialKey ? toDate(this.initialKey) : this.defaultDate);
  }

  change(key: keyof Counts, delta: number): void {
    this.state.set('idle');
    this.counts.update(counts => ({ ...counts, [key]: Math.max(0, counts[key] + delta) }));
  }

  private readonly dateKey = computed(() => toDateKey(this.date()));

  value(): Visit | null {
    const visitDate = this.dateKey();
    return visitDate ? { visitDate, ...this.counts() } : null;
  }

  markSaved(visit: Visit): void {
    const saved = new Map(this.saved());
    if (!saved.has(visit.visitDate)) {
      const latest = [...saved.keys()].sort().at(-1);
      if (latest) saved.delete(latest);
    }
    this.saved.set(saved.set(visit.visitDate, visit));
    this.initialKey = visit.visitDate;
    this.state.set('idle');
  }
}
