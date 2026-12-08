ALTER TABLE bbs_analytics_result
    DROP CONSTRAINT bbs_analytics_result_bar_id_fk,
    ADD CONSTRAINT bbs_analytics_result_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE;
