ALTER TABLE submission_answer ADD COLUMN teacher_review jsonb;
ALTER TABLE submission_answer ADD CONSTRAINT submission_answer_teacher_review_check
  CHECK (teacher_review IS NULL OR jsonb_typeof(teacher_review) = 'object');

CREATE TABLE submission_answer_review (
  submission_id uuid NOT NULL,
  practice_item_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  request_id uuid NOT NULL,
  reviewed_by uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  reviewer_name text NOT NULL,
  previous_is_correct boolean,
  is_correct boolean NOT NULL,
  feedback text NOT NULL CHECK (char_length(trim(feedback)) BETWEEN 1 AND 1200),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, practice_item_id, revision),
  UNIQUE (submission_id, request_id),
  FOREIGN KEY (submission_id, practice_item_id)
    REFERENCES submission_answer(submission_id, practice_item_id) ON DELETE RESTRICT
);
