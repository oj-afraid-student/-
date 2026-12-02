CREATE TABLE classroom (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  join_code text NOT NULL UNIQUE CHECK (join_code ~ '^[A-F0-9]{12}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX classroom_teacher_idx ON classroom(teacher_id, created_at DESC);

CREATE TABLE classroom_member (
  classroom_id uuid NOT NULL REFERENCES classroom(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (classroom_id, student_id)
);
CREATE INDEX classroom_member_student_idx ON classroom_member(student_id);

CREATE TABLE classroom_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id uuid NOT NULL REFERENCES classroom(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 120),
  published_at timestamptz
);
CREATE INDEX classroom_task_classroom_idx ON classroom_task(classroom_id, published_at DESC);

CREATE TABLE classroom_task_student (
  task_id uuid NOT NULL REFERENCES classroom_task(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT,
  PRIMARY KEY (task_id, student_id)
);

CREATE TABLE classroom_task_question (
  task_id uuid NOT NULL REFERENCES classroom_task(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 100),
  question_version_id uuid NOT NULL REFERENCES question_version(id) ON DELETE RESTRICT,
  PRIMARY KEY (task_id, position),
  UNIQUE (task_id, question_version_id)
);

ALTER TABLE practice ADD CONSTRAINT practice_id_user_key UNIQUE (id, user_id);

CREATE TABLE classroom_task_practice (
  task_id uuid NOT NULL,
  student_id uuid NOT NULL,
  practice_id uuid NOT NULL UNIQUE,
  PRIMARY KEY (task_id, student_id),
  FOREIGN KEY (task_id, student_id)
    REFERENCES classroom_task_student(task_id, student_id) ON DELETE RESTRICT,
  FOREIGN KEY (practice_id, student_id)
    REFERENCES practice(id, user_id) ON DELETE RESTRICT
);
