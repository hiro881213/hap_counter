CREATE TYPE bbs_post_type AS ENUM ('INDIVIDUAL', 'REPLY');

ALTER TABLE happing_bar_info
    ADD COLUMN post_type bbs_post_type NOT NULL DEFAULT 'INDIVIDUAL';

COMMENT ON COLUMN happing_bar_info.post_type IS '投稿タイプ（INDIVIDUAL: 個別投稿型、REPLY: 返信投稿型）';
