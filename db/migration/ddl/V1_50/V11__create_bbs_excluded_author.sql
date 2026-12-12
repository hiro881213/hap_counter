CREATE TABLE bbs_excluded_author (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),                     -- 除外投稿者ID
    bar_id UUID NOT NULL,                                              -- 店舗ID
    author_name VARCHAR(32) NOT NULL,                                  -- 除外する投稿者名
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 登録日時
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 更新日時
    CONSTRAINT bbs_excluded_author_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE,
    CONSTRAINT bbs_excluded_author_bar_name_unique UNIQUE (bar_id, author_name),
    CONSTRAINT bbs_excluded_author_name_not_blank CHECK (author_name ~ '[^[:space:]　]')
);

CREATE FUNCTION set_bbs_excluded_author_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER bbs_excluded_author_update_timestamp
    BEFORE UPDATE ON bbs_excluded_author
    FOR EACH ROW EXECUTE FUNCTION set_bbs_excluded_author_updated_at();
