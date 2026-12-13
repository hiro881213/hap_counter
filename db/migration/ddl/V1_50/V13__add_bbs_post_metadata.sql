CREATE TYPE bbs_author_type AS ENUM ('MAN', 'WOMEN', 'CAPPLE', 'OTHER');

ALTER TABLE single_bbs_info
    ADD COLUMN posted_at TIMESTAMPTZ,
    ADD COLUMN author_type bbs_author_type NOT NULL DEFAULT 'OTHER';

COMMENT ON COLUMN single_bbs_info.created_at IS '投稿を取得したバッチの実行日時';
COMMENT ON COLUMN single_bbs_info.posted_at IS '掲示板の投稿日時（不明の場合はNULL）';
COMMENT ON COLUMN single_bbs_info.author_type IS '投稿者タイプ';
