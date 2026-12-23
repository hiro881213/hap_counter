-- 投稿者名が同じでも、性別が違えば別の投稿者として登録できるようにする。
ALTER TABLE bbs_author_visit_history
    DROP CONSTRAINT bbs_author_visit_history_bar_author_page_unique,
    ADD CONSTRAINT bbs_author_visit_history_bar_author_type_page_unique
        UNIQUE (bar_id, author_name, author_type, page);
