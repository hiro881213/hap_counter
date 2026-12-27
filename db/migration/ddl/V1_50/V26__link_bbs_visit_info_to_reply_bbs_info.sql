-- 来店情報を、個別投稿型（bbs_id）と返信投稿型（reply_bbs_id）のどちらか一方の投稿に紐付ける。
ALTER TABLE bbs_visit_info
    ALTER COLUMN bbs_id DROP NOT NULL,
    ADD COLUMN reply_bbs_id UUID,
    ADD CONSTRAINT bbs_visit_info_reply_bbs_id_fk
        FOREIGN KEY (reply_bbs_id) REFERENCES reply_bbs_info (bbs_id) ON DELETE CASCADE,
    ADD CONSTRAINT bbs_visit_info_reply_post_date_unique UNIQUE (reply_bbs_id, visit_date),
    ADD CONSTRAINT bbs_visit_info_single_or_reply CHECK (num_nonnulls(bbs_id, reply_bbs_id) = 1);

COMMENT ON COLUMN bbs_visit_info.bbs_id IS '個別投稿型の掲示板投稿ID（返信投稿型の場合はNULL）';
COMMENT ON COLUMN bbs_visit_info.reply_bbs_id IS '返信投稿型の掲示板投稿ID（個別投稿型の場合はNULL）';
