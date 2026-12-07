ALTER TABLE happing_bar_info
    ADD COLUMN identifier VARCHAR(32),  -- 店舗識別子
    ADD CONSTRAINT happing_bar_info_identifier_alphanumeric
        CHECK (identifier COLLATE "C" ~ '^[A-Za-z0-9]{1,32}$');
