CREATE TABLE store_visitor_summary (                                    -- 来店者集計
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),                      -- 識別ID
    bar_id UUID NOT NULL,                                               -- 店舗ID
    visit_date DATE NOT NULL,                                           -- 来店日
    male_count INTEGER NOT NULL DEFAULT 0 CHECK (male_count >= 0),      -- 男性数
    female_count INTEGER NOT NULL DEFAULT 0 CHECK (female_count >= 0),  -- 女性数
    unknown_gender_count INTEGER NOT NULL DEFAULT 0 CHECK (unknown_gender_count >= 0),  -- 不明数
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,          -- 登録日時
    CONSTRAINT store_visitor_summary_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE,
    CONSTRAINT store_visitor_summary_bar_date_unique UNIQUE (bar_id, visit_date)
);
