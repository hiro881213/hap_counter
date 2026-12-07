CREATE TABLE single_bbs_info (
    bbs_id UUID PRIMARY KEY,                                           -- 掲示板投稿ID
    bbs_internal_no NUMERIC(16, 0) NOT NULL,                           -- 掲示板内番号
    author_name VARCHAR(32) NOT NULL,                                  -- 投稿者名
    title VARCHAR(126) NOT NULL,                                       -- タイトル
    content VARCHAR(300) NOT NULL,                                     -- 本文
    visit_date DATE NOT NULL,                                          -- 来店日
    bar_id UUID NOT NULL,                                              -- 店舗ID
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,        -- 投稿日時
    CONSTRAINT single_bbs_info_bbs_internal_no_nonnegative CHECK (bbs_internal_no >= 0),
    CONSTRAINT single_bbs_info_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id)
);

CREATE INDEX single_bbs_info_bar_id_idx ON single_bbs_info (bar_id);
