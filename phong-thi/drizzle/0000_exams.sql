CREATE TABLE exam (id TEXT PRIMARY KEY, body TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE attempt (id TEXT PRIMARY KEY, exam_id TEXT NOT NULL, student TEXT NOT NULL, name_key TEXT NOT NULL, started INTEGER NOT NULL, deadline INTEGER NOT NULL, finished INTEGER, reason TEXT, score INTEGER, answers TEXT NOT NULL DEFAULT '{}', FOREIGN KEY (exam_id) REFERENCES exam(id));
--> statement-breakpoint
CREATE INDEX attempt_exam_name ON attempt(exam_id, name_key);
