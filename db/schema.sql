-- Phase 3 schema. Safe to re-run: every statement is IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS borrowers (
  id text PRIMARY KEY,
  name text NOT NULL,
  phone_last4 text NOT NULL,
  date_of_birth date NOT NULL,
  language text NOT NULL,
  loan_id text NOT NULL,
  product text NOT NULL,
  emi_amount integer NOT NULL,           -- rupees
  due_date date NOT NULL,
  days_overdue integer NOT NULL,
  scenario text NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id text NOT NULL REFERENCES borrowers(id),
  mode text NOT NULL CHECK (mode IN ('text', 'voice')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

-- The transcript: one row per message.
CREATE TABLE IF NOT EXISTS turns (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- End-of-conversation extraction (PLAN.md requirement 5).
CREATE TABLE IF NOT EXISTS outcomes (
  conversation_id uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('promise_to_pay', 'later_date', 'dispute', 'wrong_number', 'third_party',
    'hardship_handoff', 'human_requested', 'no_resolution', 'abusive_ended', 'no_response')),
  promised_date date,
  promised_amount integer,               -- rupees
  sentiment text CHECK (sentiment IN ('positive', 'neutral', 'negative')),
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Phase 4: "call me at X" (honoured by the call-policy check).
ALTER TABLE outcomes ADD COLUMN IF NOT EXISTS callback_at timestamptz;

-- Handoffs (PLAN.md requirement 4).
CREATE TABLE IF NOT EXISTS callback_tasks (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feedback (
  conversation_id uuid PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Daily usage counters for the free-tier caps. day = Pacific date (Gemini's quota resets at midnight Pacific).
CREATE TABLE IF NOT EXISTS usage (
  day date NOT NULL,
  kind text NOT NULL,                    -- conversation | llm | stt | sarvam_chars
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

-- Phase 5 step 1: observability on assistant turns (which rule decided the reply, which model, how long each hop took).
ALTER TABLE turns ADD COLUMN IF NOT EXISTS decision text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS model text;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS stt_ms int;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS llm_ms int;

-- Latency P50/P90: the browser's side of each voice turn (end-of-speech wait, network, first sound of the reply, total felt wait).
ALTER TABLE turns ADD COLUMN IF NOT EXISTS vad_ms int;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS net_ms int;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS tts_ms int;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS felt_ms int;
ALTER TABLE turns ADD COLUMN IF NOT EXISTS tts_vendor text;
