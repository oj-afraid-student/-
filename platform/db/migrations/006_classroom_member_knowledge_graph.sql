CREATE TABLE classroom_member_knowledge_graph (
  classroom_id uuid NOT NULL REFERENCES classroom(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (subject IN ('MATH', 'PHYSICS')),
  revision integer NOT NULL CHECK (revision > 0),
  changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
  PRIMARY KEY (classroom_id, student_id, subject)
);
