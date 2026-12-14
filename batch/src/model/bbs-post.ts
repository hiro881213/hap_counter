export interface BbsPost {
  internalNo: string;
  authorName: string;
  authorType: 'MAN' | 'WOMAN' | 'CAPPLE' | 'OTHER';
  postedAt: Date | null;
  title: string;
  content: string;
}
