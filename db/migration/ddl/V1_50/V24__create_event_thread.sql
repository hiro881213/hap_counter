CREATE TABLE event_thread (                                      -- イベントスレッド
    thread_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),        -- スレッドID
    bar_id UUID NOT NULL,                                        -- 店舗ID
    visit_date DATE NOT NULL,                                    -- 来店日
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 作成日時
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 更新日時
    CONSTRAINT event_thread_bar_id_fk
        FOREIGN KEY (bar_id) REFERENCES happing_bar_info (id) ON DELETE CASCADE
);

CREATE INDEX event_thread_bar_date_idx ON event_thread (bar_id, visit_date);

CREATE FUNCTION set_event_thread_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER event_thread_update_timestamp
    BEFORE UPDATE ON event_thread
    FOR EACH ROW EXECUTE FUNCTION set_event_thread_updated_at();
