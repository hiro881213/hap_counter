export interface BbsPost {
  internalNo: string;
  authorName: string;
  authorType: 'MAN' | 'WOMAN' | 'CAPPLE' | 'OTHER';
  postedAt: Date | null;
  title: string;
  content: string;
}

/** 返信投稿型の掲示板で、店舗が投稿したイベントのスレッド。 */
export interface EventThread {
  internalNo: string;
  /** イベントの来店日（YYYY-MM-DD）。 */
  visitDate: string;
}

export interface ReplyBbsPost extends BbsPost {
  /** 返信先のイベントのスレッドの投稿No。イベントへの返信でない場合は null になる。 */
  eventNo: string | null;
}

/** 返信投稿型の掲示板の解析結果。 */
export interface ReplyBbs {
  /** 返信の有無にかかわらず、タイトルから来店日を読めたイベント。 */
  events: EventThread[];
  posts: ReplyBbsPost[];
}
