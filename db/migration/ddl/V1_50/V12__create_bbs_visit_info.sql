ALTER TABLE single_bbs_info
    ADD CONSTRAINT single_bbs_info_bar_number_unique UNIQUE (bar_id, bbs_internal_no);

-- 複合ユニークインデックスの先頭列で店舗検索もできる。
DROP INDEX single_bbs_info_bar_id_idx;

CREATE TABLE bbs_visit_info (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bbs_id UUID NOT NULL REFERENCES single_bbs_info (bbs_id) ON DELETE CASCADE,
    visit_date DATE NOT NULL,
    male_count INTEGER NOT NULL DEFAULT 0 CHECK (male_count >= 0),
    female_count INTEGER NOT NULL DEFAULT 0 CHECK (female_count >= 0),
    unknown_gender_count INTEGER NOT NULL DEFAULT 0 CHECK (unknown_gender_count >= 0),
    CONSTRAINT bbs_visit_info_post_date_unique UNIQUE (bbs_id, visit_date)
);

INSERT INTO bbs_visit_info (bbs_id, visit_date)
SELECT bbs_id, visit_date FROM single_bbs_info;

ALTER TABLE single_bbs_info DROP COLUMN visit_date;

CREATE INDEX bbs_visit_info_visit_date_idx ON bbs_visit_info (visit_date);
