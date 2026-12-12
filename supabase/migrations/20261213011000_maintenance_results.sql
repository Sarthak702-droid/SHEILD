SET LOCAL search_path=shield,extensions,public;
ALTER TABLE results DROP CONSTRAINT results_kind_check;
ALTER TABLE results ADD CONSTRAINT results_kind_check CHECK(kind IN ('inspection','action','maintenance'));
