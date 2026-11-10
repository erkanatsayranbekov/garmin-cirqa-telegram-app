CREATE TABLE IF NOT EXISTS cirqa_batches (
  family text NOT NULL, day date NOT NULL, payload jsonb NOT NULL, fetched timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family, day)
);
CREATE TABLE IF NOT EXISTS cirqa_daily (
  family text NOT NULL, day date NOT NULL, values_json jsonb NOT NULL DEFAULT '{}', measured jsonb NOT NULL DEFAULT '{}',
  fetched timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(family, day)
);
CREATE TABLE IF NOT EXISTS cirqa_sync (
  family text PRIMARY KEY, next_day date, completed date, state text NOT NULL DEFAULT 'missing', retry_at timestamptz
);
CREATE TABLE IF NOT EXISTS cirqa_issues (
  family text NOT NULL, day date NOT NULL, state text NOT NULL, PRIMARY KEY(family,day)
);
CREATE TABLE IF NOT EXISTS cirqa_activities (
  id text PRIMARY KEY, day date NOT NULL, sport text NOT NULL, record jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS cirqa_activity_page ON cirqa_activities(day DESC,id DESC);
CREATE TABLE IF NOT EXISTS cirqa_details (
  family text NOT NULL, item text NOT NULL, payload jsonb NOT NULL, fetched timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (family,item)
);
