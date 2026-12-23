-- 来店履歴に登録して削除した投稿の来店情報。
-- 投稿を削除した後も来店者集計を作り直せるようにし、同じ投稿がBBS解析で再び登録されるのを防ぐ。
CREATE TABLE bbs_processed_visit (                                      -- 処理済みの来店情報
    bar_id UUID NOT NULL,                                               -- 店舗ID
    bbs_internal_no NUMERIC(16, 0) NOT NULL,                            -- 掲示板内番号
    visit_date DATE NOT NULL,                                           -- 来店日
    male_count INTEGER NOT NULL DEFAULT 0 CHECK (male_count >= 0),      -- 男性数
    female_count INTEGER NOT NULL DEFAULT 0 CHECK (female_count >= 0),  -- 女性数
    unknown_gender_count INTEGER NOT NULL DEFAULT 0 CHECK (unknown_gender_count >= 0),  -- 不明数
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 登録日時
    CONSTRAINT bbs_processed_visit_pkey PRIMARY KEY (bar_id, bbs_internal_no, visit_date),
    CONSTRAINT bbs_processed_visit_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE
);

CREATE INDEX bbs_processed_visit_visit_date_idx ON bbs_processed_visit (visit_date);
