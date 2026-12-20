-- Apply explicitly before enabling quizzes; no public Data API access.
BEGIN;
CREATE SCHEMA IF NOT EXISTS quiz_private;
REVOKE ALL ON SCHEMA quiz_private FROM PUBLIC;
CREATE TABLE IF NOT EXISTS quiz_private.quizzes (
 id uuid PRIMARY KEY, title text NOT NULL, instructions text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','closed')),
 duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 60 AND 86400), attempt_limit integer NOT NULL DEFAULT 1 CHECK(attempt_limit BETWEEN 1 AND 100),
 passing_percentage numeric(5,2) NOT NULL CHECK(passing_percentage BETWEEN 0 AND 100), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz
);
CREATE TABLE IF NOT EXISTS quiz_private.questions (
 id uuid PRIMARY KEY, quiz_id uuid NOT NULL REFERENCES quiz_private.quizzes(id) ON DELETE CASCADE, position integer NOT NULL CHECK(position >= 0), question_type text NOT NULL CHECK(question_type IN ('single_choice','multiple_choice','free_text')), prompt text NOT NULL, points numeric(10,2) NOT NULL CHECK(points > 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(quiz_id,position)
);
CREATE TABLE IF NOT EXISTS quiz_private.options (
 id uuid PRIMARY KEY, question_id uuid NOT NULL REFERENCES quiz_private.questions(id) ON DELETE CASCADE, position integer NOT NULL CHECK(position >= 0), option_text text NOT NULL, is_correct boolean NOT NULL, UNIQUE(question_id,position)
);
CREATE TABLE IF NOT EXISTS quiz_private.participants (
 id uuid PRIMARY KEY, quiz_id uuid NOT NULL REFERENCES quiz_private.quizzes(id) ON DELETE CASCADE, full_name text NOT NULL, email text NOT NULL, normalized_email text NOT NULL, email_verified_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(quiz_id,normalized_email)
);
CREATE TABLE IF NOT EXISTS quiz_private.email_verifications (
 id uuid PRIMARY KEY, quiz_id uuid NOT NULL REFERENCES quiz_private.quizzes(id) ON DELETE CASCADE, normalized_email text NOT NULL, code_verifier text NOT NULL, expires_at timestamptz NOT NULL, failed_attempts integer NOT NULL DEFAULT 0, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS quiz_private.attempts (
 id uuid PRIMARY KEY, quiz_id uuid NOT NULL REFERENCES quiz_private.quizzes(id) ON DELETE CASCADE, participant_id uuid NOT NULL REFERENCES quiz_private.participants(id) ON DELETE CASCADE, start_request_id uuid NOT NULL UNIQUE, attempt_number integer NOT NULL CHECK(attempt_number > 0), participant_name text NOT NULL,
 status text NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress','pending_review','finalized')), started_at timestamptz NOT NULL DEFAULT now(), deadline_at timestamptz NOT NULL, submitted_at timestamptz, submission_reason text CHECK(submission_reason IN ('participant','expired')),
 max_points numeric(12,2) NOT NULL, automatic_points numeric(12,2), manual_points numeric(12,2), final_points numeric(12,2), passed boolean, finalized_at timestamptz, access_secret_verifier text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(participant_id,attempt_number)
);
CREATE TABLE IF NOT EXISTS quiz_private.answers (
 id uuid PRIMARY KEY, attempt_id uuid NOT NULL REFERENCES quiz_private.attempts(id) ON DELETE CASCADE, question_id uuid NOT NULL REFERENCES quiz_private.questions(id) ON DELETE RESTRICT, free_text text, awarded_points numeric(10,2) CHECK(awarded_points >= 0), graded_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(attempt_id,question_id)
);
CREATE TABLE IF NOT EXISTS quiz_private.answer_selections (
 answer_id uuid NOT NULL REFERENCES quiz_private.answers(id) ON DELETE CASCADE, option_id uuid NOT NULL REFERENCES quiz_private.options(id) ON DELETE RESTRICT, PRIMARY KEY(answer_id,option_id)
);
CREATE TABLE IF NOT EXISTS quiz_private.result_emails (
 id uuid PRIMARY KEY, attempt_id uuid NOT NULL UNIQUE REFERENCES quiz_private.attempts(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','failed')), attempt_count integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(), locked_until timestamptz, provider_message_id text, last_error text, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS quiz_questions_quiz_idx ON quiz_private.questions(quiz_id);
CREATE INDEX IF NOT EXISTS quiz_options_question_idx ON quiz_private.options(question_id);
CREATE INDEX IF NOT EXISTS quiz_verification_lookup_idx ON quiz_private.email_verifications(quiz_id,normalized_email,created_at DESC);
CREATE INDEX IF NOT EXISTS quiz_attempts_deadline_idx ON quiz_private.attempts(deadline_at) WHERE status='in_progress';
CREATE INDEX IF NOT EXISTS quiz_attempts_quiz_idx ON quiz_private.attempts(quiz_id,created_at DESC);
CREATE INDEX IF NOT EXISTS quiz_answers_question_idx ON quiz_private.answers(question_id);
CREATE INDEX IF NOT EXISTS quiz_selections_option_idx ON quiz_private.answer_selections(option_id);
CREATE INDEX IF NOT EXISTS quiz_result_email_due_idx ON quiz_private.result_emails(next_attempt_at) WHERE status IN ('pending','failed','processing');
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='quiz_private' LOOP EXECUTE format('ALTER TABLE quiz_private.%I ENABLE ROW LEVEL SECURITY',t.tablename); EXECUTE format('REVOKE ALL ON TABLE quiz_private.%I FROM PUBLIC',t.tablename); END LOOP; IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON SCHEMA quiz_private FROM anon; REVOKE ALL ON ALL TABLES IN SCHEMA quiz_private FROM anon; END IF; IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON SCHEMA quiz_private FROM authenticated; REVOKE ALL ON ALL TABLES IN SCHEMA quiz_private FROM authenticated; END IF; END $$;
COMMIT;
