ALTER TABLE happing_bar_info                                      -- 店舗情報
    ADD COLUMN location_id UUID,                                  -- 場所ID
    ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- 登録日付
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,  -- 更新日付
    ADD CONSTRAINT happing_bar_info_location_id_fk
        FOREIGN KEY (location_id) REFERENCES location_master (identifier_id);

CREATE INDEX happing_bar_info_location_id_idx ON happing_bar_info (location_id);

CREATE FUNCTION set_happing_bar_info_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER happing_bar_info_update_timestamp
    BEFORE UPDATE ON happing_bar_info
    FOR EACH ROW EXECUTE FUNCTION set_happing_bar_info_updated_at();
