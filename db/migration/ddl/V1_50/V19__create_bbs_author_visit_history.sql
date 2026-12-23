CREATE TABLE bbs_author_visit_history (                                 -- 投稿者別来店履歴
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),                      -- 識別ID
    bar_id UUID NOT NULL,                                               -- 店舗ID
    author_name VARCHAR(32) NOT NULL,                                   -- ユーザ名（BBSの投稿者名）
    page NUMERIC(4, 0) NOT NULL,                                        -- ページ
    visit_dates DATE[] NOT NULL DEFAULT '{}',                           -- 来店年月日リスト（10個まで）
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 登録日時
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 更新日時
    CONSTRAINT bbs_author_visit_history_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE,
    CONSTRAINT bbs_author_visit_history_bar_author_page_unique UNIQUE (bar_id, author_name, page),
    CONSTRAINT bbs_author_visit_history_page_nonnegative CHECK (page >= 0),
    CONSTRAINT bbs_author_visit_history_visit_dates_limit CHECK (cardinality(visit_dates) <= 10),
    CONSTRAINT bbs_author_visit_history_visit_dates_not_null CHECK (array_position(visit_dates, NULL) IS NULL)
);

CREATE FUNCTION set_bbs_author_visit_history_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER bbs_author_visit_history_update_timestamp
    BEFORE UPDATE ON bbs_author_visit_history
    FOR EACH ROW EXECUTE FUNCTION set_bbs_author_visit_history_updated_at();
