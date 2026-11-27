export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '001_initial',
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        login TEXT UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('reader', 'admin')),
        password_hash TEXT,
        tutor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX single_admin ON users(role) WHERE role = 'admin';
      CREATE INDEX users_tutor ON users(tutor_id);

      CREATE TABLE invites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('activate', 'reset')),
        token_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX invites_user ON invites(user_id, purpose);

      CREATE TABLE sessions (
              id         TEXT PRIMARY KEY,
              user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              token_hash TEXT NOT NULL,
              created_at TEXT NOT NULL,
              expires_at TEXT NOT NULL,
              last_seen  TEXT NOT NULL,
              user_agent TEXT
            );

      CREATE INDEX sessions_user ON sessions(user_id);

      CREATE INDEX sessions_expires ON sessions(expires_at);

      CREATE TABLE login_attempts (
              key      TEXT PRIMARY KEY,
              count    INTEGER NOT NULL,
              first_at TEXT NOT NULL,
              until    TEXT
            );

      CREATE TABLE saved_words (
              user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              word           TEXT NOT NULL,
              display        TEXT NOT NULL DEFAULT '',
              base           TEXT,
              pos            TEXT NOT NULL DEFAULT '',
              translations   TEXT NOT NULL DEFAULT '[]',
              book_id        TEXT NOT NULL DEFAULT '',
              book_title     TEXT NOT NULL DEFAULT '',
              added_at       TEXT NOT NULL,
              due            TEXT NOT NULL,
              stability      REAL NOT NULL,
              difficulty     REAL NOT NULL,
              elapsed_days   REAL NOT NULL,
              scheduled_days REAL NOT NULL,
              learning_steps INTEGER NOT NULL,
              reps           INTEGER NOT NULL,
              lapses         INTEGER NOT NULL,
              state          INTEGER NOT NULL,
              last_review    TEXT, sentence TEXT, example TEXT, example_hint TEXT, mnemonic TEXT, starred_at TEXT, mnemonic_none INTEGER NOT NULL DEFAULT 0, usual_translations TEXT, usual_pos TEXT, translation_choice TEXT CHECK (translation_choice IN ('ai')),
              PRIMARY KEY (user_id, word)
            );

      CREATE INDEX saved_words_due ON saved_words(user_id, due);

      CREATE TABLE review_logs (
              id           TEXT PRIMARY KEY,
              user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              word         TEXT NOT NULL,
              rating       INTEGER NOT NULL,
              reviewed_at  TEXT NOT NULL,
              elapsed_days REAL NOT NULL
            );

      CREATE INDEX review_logs_user ON review_logs(user_id, reviewed_at);

      CREATE TABLE positions (
              user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              book_id    TEXT NOT NULL,
              chapter_id TEXT NOT NULL,
              scroll_y   INTEGER NOT NULL DEFAULT 0,
              percent    REAL NOT NULL DEFAULT 0,
              updated_at TEXT NOT NULL,
              PRIMARY KEY (user_id, book_id)
            );

      CREATE INDEX positions_recent ON positions(user_id, updated_at DESC);

      CREATE TABLE grammar_progress (
              user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              rule_id    TEXT NOT NULL,
              learned_at TEXT NOT NULL,
              PRIMARY KEY (user_id, rule_id)
            );

      CREATE TABLE reading_events (
              id         TEXT PRIMARY KEY,
              user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              book_id    TEXT NOT NULL,
              chapter_id TEXT NOT NULL,
              at         TEXT NOT NULL,
              seconds    INTEGER NOT NULL,
              words_est  REAL NOT NULL
            );

      CREATE INDEX reading_events_user ON reading_events(user_id, at);

      CREATE TABLE daily_stats (
              user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              day     TEXT NOT NULL,
              seconds INTEGER NOT NULL DEFAULT 0,
              words   REAL NOT NULL DEFAULT 0,
              PRIMARY KEY (user_id, day)
            );

      CREATE TABLE usage (
              user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              period   TEXT NOT NULL,
              ai_calls INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY (user_id, period)
            );

      CREATE TABLE ai_log (
              id            TEXT PRIMARY KEY,
              user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              at            TEXT NOT NULL,
              sentence_hash TEXT NOT NULL,
              cache_hit     INTEGER NOT NULL,
              cost_est      REAL NOT NULL DEFAULT 0
            , prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, provider TEXT, model TEXT);

      CREATE INDEX ai_log_at ON ai_log(at);

      CREATE TABLE analysis_cache (
              sentence_hash TEXT PRIMARY KEY,
              sentence      TEXT NOT NULL,
              analysis      TEXT NOT NULL,
              model         TEXT NOT NULL,
              created_at    TEXT NOT NULL
            );

      CREATE INDEX ai_log_user_at ON ai_log(user_id, at);

      CREATE TABLE consents (
              user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              kind    TEXT NOT NULL CHECK (kind IN ('pdn', 'terms')),
              version TEXT NOT NULL,
              at      TEXT NOT NULL,
              PRIMARY KEY (user_id, kind, version)
            );

      CREATE TABLE "books" (
              id               TEXT PRIMARY KEY,
              user_id          TEXT REFERENCES users(id) ON DELETE SET NULL,
              storage_dir      TEXT NOT NULL,
              title            TEXT NOT NULL,
              author           TEXT NOT NULL DEFAULT '',
              language         TEXT NOT NULL DEFAULT 'en',
              cover            TEXT,
              chapters         TEXT NOT NULL,
              words            INTEGER NOT NULL DEFAULT 0,
              first_chapter_id TEXT NOT NULL,
              fingerprint      TEXT NOT NULL,
              bytes            INTEGER NOT NULL DEFAULT 0,
              created_at       TEXT NOT NULL,
              is_public        INTEGER NOT NULL DEFAULT 0,
              genre            TEXT,
              level            TEXT
            , dict_version INTEGER NOT NULL DEFAULT 1);

      CREATE INDEX books_user ON books(user_id, created_at DESC);

      CREATE UNIQUE INDEX books_user_fingerprint ON books(user_id, fingerprint);

      CREATE UNIQUE INDEX books_public_fingerprint ON books(fingerprint) WHERE is_public = 1;

      CREATE TABLE word_audio (
              word       TEXT PRIMARY KEY,
              file       TEXT,
              checked_at TEXT NOT NULL
            );

      CREATE TABLE word_mnemonics (
              word        TEXT PRIMARY KEY,
              mnemonic    TEXT,
              none        INTEGER NOT NULL DEFAULT 0,
              version     INTEGER NOT NULL DEFAULT 1,
              draft       TEXT,
              draft_none  INTEGER,
              draft_at    TEXT,
              created_at  TEXT NOT NULL,
              updated_at  TEXT NOT NULL
            );

      CREATE TABLE mnemonic_votes (
              user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              word     TEXT NOT NULL,
              version  INTEGER NOT NULL,
              vote     INTEGER NOT NULL CHECK (vote IN (-1, 1)),
              voted_at TEXT NOT NULL,
              PRIMARY KEY (user_id, word)
            );

      CREATE INDEX mnemonic_votes_word ON mnemonic_votes (word, version);

      CREATE TABLE practice_logs (
              id          TEXT PRIMARY KEY,
              user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              word        TEXT NOT NULL,
              mode        TEXT NOT NULL,
              practiced_at TEXT NOT NULL
            );

      CREATE INDEX practice_logs_user ON practice_logs(user_id, practiced_at);

      CREATE TABLE cloze_rounds (
              user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
              round_id   TEXT NOT NULL,
              words      TEXT NOT NULL,
              last_word  TEXT,
              updated_at INTEGER NOT NULL DEFAULT 0,
              finished   INTEGER NOT NULL DEFAULT 0
            );
    `,
  },
  {
    name: '002_installed_library_books',
    sql: `
      CREATE TABLE installed_library_books (
        fingerprint TEXT PRIMARY KEY
      );
    `,
  },
  {
    name: '003_private_analysis_cache',
    sql: `
      CREATE TABLE private_analysis_cache (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sentence_hash TEXT NOT NULL,
        analysis TEXT NOT NULL,
        PRIMARY KEY (user_id, sentence_hash)
      );
    `,
  },
];
