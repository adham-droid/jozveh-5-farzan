PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS classroom_classes (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, teacher_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1))
) STRICT;
CREATE TABLE IF NOT EXISTS classroom_invites (
 token_hash TEXT PRIMARY KEY, class_id TEXT NOT NULL REFERENCES classroom_classes(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL, used_by TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS classroom_students (
 id TEXT PRIMARY KEY, class_id TEXT NOT NULL REFERENCES classroom_classes(id) ON DELETE CASCADE,
 full_name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invite_hash TEXT NOT NULL UNIQUE,
 enrolled_at INTEGER NOT NULL, notice_version TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS classroom_students_class ON classroom_students(class_id);
CREATE TABLE IF NOT EXISTS classroom_attempts (
 student_id TEXT NOT NULL REFERENCES classroom_students(id) ON DELETE CASCADE,
 event_id TEXT NOT NULL, taken_at INTEGER NOT NULL, received_at INTEGER NOT NULL,
 payload_hash TEXT NOT NULL, total INTEGER NOT NULL CHECK(total BETWEEN 1 AND 160),
 correct INTEGER NOT NULL CHECK(correct BETWEEN 0 AND total),
 blank INTEGER NOT NULL CHECK(blank BETWEEN 0 AND total-correct),
 PRIMARY KEY(student_id,event_id)
) STRICT;
CREATE TABLE IF NOT EXISTS classroom_scope_results (
 student_id TEXT NOT NULL, event_id TEXT NOT NULL, book TEXT NOT NULL, scope TEXT NOT NULL,
 total INTEGER NOT NULL CHECK(total BETWEEN 1 AND 160), correct INTEGER NOT NULL CHECK(correct BETWEEN 0 AND total),
 blank INTEGER NOT NULL CHECK(blank BETWEEN 0 AND total-correct),
 PRIMARY KEY(student_id,event_id,book,scope),
 FOREIGN KEY(student_id,event_id) REFERENCES classroom_attempts(student_id,event_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS classroom_scopes_student ON classroom_scope_results(student_id,book,scope);
