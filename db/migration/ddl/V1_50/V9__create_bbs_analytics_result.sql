CREATE TYPE bbs_analytics_result_status AS ENUM ('SUCCESS', 'ERROR', 'PENDING');

CREATE TABLE bbs_analytics_result (
    id UUID PRIMARY KEY,                                        -- 処理の識別子
    bar_id UUID NOT NULL,                                       -- 店舗ID
    last_executed_at TIMESTAMPTZ,                               -- 直近の実行日時（未実行時はNULL）
    result_status bbs_analytics_result_status NOT NULL,        -- 処理結果
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- 作成日時
    CONSTRAINT bbs_analytics_result_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id)
);

CREATE INDEX bbs_analytics_result_bar_id_idx ON bbs_analytics_result (bar_id);
