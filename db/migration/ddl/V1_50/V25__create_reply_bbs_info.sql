-- 返信投稿型の掲示板の投稿。single_bbs_info と同じ項目に、親スレッドIDを加える。
CREATE TABLE reply_bbs_info (                                          -- 返信型掲示板情報
    bbs_id UUID PRIMARY KEY,                                           -- 掲示板投稿ID
    bbs_internal_no NUMERIC(16, 0) NOT NULL,                           -- 掲示板内番号
    author_name VARCHAR(32) NOT NULL,                                  -- 投稿者名
    title VARCHAR(126) NOT NULL,                                       -- タイトル
    content VARCHAR(300) NOT NULL,                                     -- 本文
    bar_id UUID NOT NULL,                                              -- 店舗ID
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,         -- 投稿を取得したバッチの実行日時
    posted_at TIMESTAMPTZ,                                             -- 掲示板の投稿日時（不明の場合はNULL）
    author_type bbs_author_type NOT NULL DEFAULT 'OTHER',              -- 投稿者タイプ
    analysis_status bbs_analysis_status,                               -- 解析ステータス
    parent_thread_id UUID,                                             -- 親スレッドID（親スレッドがない場合はNULL）
    CONSTRAINT reply_bbs_info_bbs_internal_no_nonnegative CHECK (bbs_internal_no >= 0),
    CONSTRAINT reply_bbs_info_bar_number_unique UNIQUE (bar_id, bbs_internal_no),
    CONSTRAINT reply_bbs_info_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id),
    CONSTRAINT reply_bbs_info_parent_thread_id_fk
        FOREIGN KEY (parent_thread_id) REFERENCES event_thread (thread_id) ON DELETE SET NULL
);

CREATE INDEX reply_bbs_info_parent_thread_id_idx ON reply_bbs_info (parent_thread_id);
