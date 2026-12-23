ALTER TABLE bbs_author_visit_history
    ADD COLUMN author_type bbs_author_type NOT NULL DEFAULT 'OTHER';

COMMENT ON COLUMN bbs_author_visit_history.author_type IS '投稿者の性別（投稿者タイプ）';
