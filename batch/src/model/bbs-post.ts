export interface BbsPost {
  internalNo: string;
  authorName: string;
  authorType: 'MAN' | 'WOMEN' | 'CAPPLE' | 'OTHER';
  postedAt: Date | null;
  title: string;
  content: string;
}
