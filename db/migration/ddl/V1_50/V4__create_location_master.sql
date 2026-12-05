CREATE TABLE location_master (
    major_category_id UUID NOT NULL,
    middle_category_id UUID,
    minor_category_id UUID,
    name VARCHAR(64) NOT NULL,
    identifier VARCHAR(32) PRIMARY KEY,
    identifier_id UUID NOT NULL DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
