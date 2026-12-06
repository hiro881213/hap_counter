CREATE TABLE location_master (                                  -- 場所マスタ
    major_category_id UUID NOT NULL,                            -- 大分類ID
    middle_category_id UUID,                                    -- 中分類ID
    minor_category_id UUID,                                     -- 小分類ID
    name VARCHAR(64) NOT NULL,                                  -- 場所名
    identifier VARCHAR(32) PRIMARY KEY,                         -- 識別子
    identifier_id UUID NOT NULL DEFAULT gen_random_uuid(),      -- 識別ID
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 登録日時
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,   -- 更新日時
    CONSTRAINT location_master_identifier_id_unique UNIQUE (identifier_id),
    CONSTRAINT location_master_identifier_letters
        CHECK (identifier COLLATE "C" ~ '^[A-Za-z]{1,32}$')
);

CREATE FUNCTION set_location_master_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER location_master_update_timestamp
    BEFORE UPDATE ON location_master
    FOR EACH ROW EXECUTE FUNCTION set_location_master_updated_at();
