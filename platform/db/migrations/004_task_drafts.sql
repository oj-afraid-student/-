ALTER TABLE classroom_task ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);
