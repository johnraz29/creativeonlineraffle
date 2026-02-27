const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// SQLite database file
const DB_PATH = path.join(__dirname, 'database.sqlite');

// Create / open DB
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('❌ Failed to connect to database:', err);
  } else {
    console.log('✅ Connected to SQLite database');
  }
});

// Initialize database tables
function initDb() {
  db.serialize(() => {
    db.run('PRAGMA foreign_keys = ON');

    // =========================
    // USERS TABLE
    // =========================
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        balance REAL DEFAULT 0,
        is_admin INTEGER DEFAULT 0
      )
    `);

    // =========================
    // BETS TABLE
    // =========================
    db.run(`
      CREATE TABLE IF NOT EXISTS bets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        numbers TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT CHECK (
          status IN ('PENDING','placed','won','lost')
        ) DEFAULT 'PENDING',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // =========================
    // TRANSACTIONS TABLE
    // =========================
    db.run(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        type TEXT CHECK (
          type IN ('topup','withdraw','payout')
        ) NOT NULL,
        amount REAL NOT NULL,
        status TEXT CHECK (
          status IN ('pending','confirmed','paid')
        ) NOT NULL,
        reference TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // =========================
    // RESULTS TABLE
    // =========================
    db.run(`
      CREATE TABLE IF NOT EXISTS results (
        id TEXT PRIMARY KEY,
        numbers TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);

    // =========================
    // INDEXES
    // =========================
    db.run(`CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bets_user_id ON bets(user_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bets_status ON bets(status)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_tx_user_id ON transactions(user_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status)`);

    console.log('✅ Database initialized');
  });
}

module.exports = {
  db,
  initDb
};
