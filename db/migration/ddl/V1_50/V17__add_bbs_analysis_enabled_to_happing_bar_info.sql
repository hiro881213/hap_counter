ALTER TABLE happing_bar_info
    ADD COLUMN bbs_analysis_enabled BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN happing_bar_info.bbs_analysis_enabled IS 'BBS解析有無フラグ';
