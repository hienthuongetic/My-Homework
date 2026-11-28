CREATE TABLE vocab_learner (
  assignment_id TEXT NOT NULL REFERENCES vocab_assignment(id),
  id TEXT NOT NULL,
  student TEXT NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (assignment_id, id)
);
--> statement-breakpoint
CREATE TABLE vocab_learned (
  assignment_id TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  card_key TEXT NOT NULL,
  PRIMARY KEY (assignment_id, learner_id, card_key),
  FOREIGN KEY (assignment_id, learner_id) REFERENCES vocab_learner(assignment_id, id)
);
