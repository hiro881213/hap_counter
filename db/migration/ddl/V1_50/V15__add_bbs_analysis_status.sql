CREATE TYPE bbs_analysis_status AS ENUM ('ERROR', 'AUTO_AI', 'MANUAL');

ALTER TABLE single_bbs_info
    ADD COLUMN analysis_status bbs_analysis_status DEFAULT NULL;

COMMENT ON COLUMN single_bbs_info.analysis_status IS '解析ステータス';
