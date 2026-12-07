ALTER TABLE happing_bar_info
    DROP CONSTRAINT happing_bar_info_identifier_alphanumeric,
    ADD CONSTRAINT happing_bar_info_identifier_format
        CHECK (identifier COLLATE "C" ~ '^[A-Za-z0-9_-]{1,32}$');
