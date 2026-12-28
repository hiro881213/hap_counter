ALTER TABLE event_thread
    ADD COLUMN bbs_internal_no NUMERIC(16, 0);

-- 列を追加する前に登録したRUSKのスレッドに、掲示板の記事番号を設定する。
UPDATE event_thread AS thread
SET bbs_internal_no = saved.bbs_internal_no
FROM happing_bar_info AS store,
    (VALUES (DATE '2026-12-28', 66411), (DATE '2026-12-29', 66526)) AS saved (visit_date, bbs_internal_no)
WHERE store.id = thread.bar_id
    AND store.identifier = 'RUSK'
    AND thread.visit_date = saved.visit_date;

ALTER TABLE event_thread
    ALTER COLUMN bbs_internal_no SET NOT NULL,
    ADD CONSTRAINT event_thread_bbs_internal_no_nonnegative CHECK (bbs_internal_no >= 0),
    ADD CONSTRAINT event_thread_bar_number_unique UNIQUE (bar_id, bbs_internal_no);

COMMENT ON COLUMN event_thread.bbs_internal_no IS '掲示板内番号';
