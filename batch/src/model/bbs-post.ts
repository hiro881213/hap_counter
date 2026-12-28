export interface BbsPost {
  internalNo: string;
  authorName: string;
  authorType: 'MAN' | 'WOMAN' | 'CAPPLE' | 'OTHER';
  postedAt: Date | null;
  title: string;
  content: string;
}

export interface ReplyBbsPost extends BbsPost {
  /** 返信先のイベントの来店日（YYYY-MM-DD）。イベントへの返信でない場合は null になる。 */
  eventDate: string | null;
}

/** 返信投稿型の掲示板の解析結果。 */
export interface ReplyBbs {
  /** 返信の有無にかかわらず、店舗が投稿したイベントの来店日（YYYY-MM-DD）。 */
  eventDates: string[];
  posts: ReplyBbsPost[];
}
