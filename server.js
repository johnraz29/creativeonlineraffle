// =========================
// IMPORTS
// =========================
const express = require('express');
const session = require('express-session');
const bodyParser = require('body-parser');
const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const flash = require('connect-flash');
const bcrypt = require('bcrypt');
const moment = require('moment-timezone');
const { v4: uuidv4 } = require('uuid');
const expressLayouts = require('express-ejs-layouts');
const { initDb, db } = require('./db');

// =========================
// CONSTANTS
// =========================
const PORT = process.env.PORT || 3000;

const ADMIN_EMAIL = 'admin@lotto.com';
const ADMIN_PANEL_PASSWORD = 'admin123';

const MIN_WITHDRAW = 500;
const MAX_WITHDRAW = 50000;

// 🔹 GCASH DETAILS (SAFE HERE)
const GCASH_NAME = 'JOHN RENZ D.';
const GCASH_NUMBER = '09123456789';

// =========================
// APP INIT (⚠️ MUST BE HERE)
// =========================
const app = express();

// =========================
// VIEW ENGINE & MIDDLEWARE
// =========================
app.set('view engine', 'ejs');
app.set('layout', 'layout');
app.set('views', __dirname + '/views');

app.use(express.static(__dirname + '/public'));
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

app.use(
  session({
    secret: 'change_this_secret',
    resave: false,
    saveUninitialized: false,
  })
);

app.use(flash());
app.use(passport.initialize());
app.use(passport.session());
app.use(expressLayouts);


// =========================
// TOP-UP ROUTES
// =========================
app.get('/topup', ensureAuthenticated, (req, res) => {
  res.render('topup', {
    user: req.user,
    gcash: {
      name: GCASH_NAME,
      number: GCASH_NUMBER
    },
    messages: req.flash()
  });
});

app.post('/topup', ensureAuthenticated, (req, res) => {
  const { amount, reference } = req.body;

  console.log(amount, reference); // DEBUG

  req.flash('success', 'Top-up request submitted');
  res.redirect('/dashboard');
});

// Make user & flash available to views
app.use((req, res, next) => {
  res.locals.user = req.user || null;
  res.locals.messages = req.flash();
  next();
});

// =========================
// DATABASE INIT
// =========================
initDb();

// =========================
// PASSPORT CONFIG
// =========================
passport.use(
  new LocalStrategy({ usernameField: 'email' }, (email, password, done) => {
    db.get(
      'SELECT * FROM users WHERE email = ?',
      [email],
      async (err, user) => {
        if (err) return done(err);
        if (!user)
          return done(null, false, { message: 'Incorrect email.' });

        const match = await bcrypt.compare(password, user.password_hash);
        if (!match)
          return done(null, false, { message: 'Incorrect password.' });

        return done(null, user);
      }
    );
  })
);

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => {
  db.get(
    'SELECT id,name,email,is_admin,balance FROM users WHERE id = ?',
    [id],
    (err, user) => done(err, user)
  );
});

// =========================
// HELPERS / GUARDS
// =========================
function ensureAuthenticated(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.redirect('/login');
}

function ensureAdmin(req, res, next) {
  if (
    req.isAuthenticated() &&
    req.user &&
    req.user.is_admin === 1 &&
    req.user.email === ADMIN_EMAIL
  ) {
    return next();
  }
  res.status(403).send('Forbidden: Admin access only');
}

function ensureAdminPanelAccess(req, res, next) {
  if (!req.session.adminVerified) {
    return res.redirect('/admin-auth');
  }
  next();
}

function manilaNow() {
  return moment().tz('Asia/Manila');
}

// =========================
// AUTO-CREATE ADMIN
// =========================
db.get(
  'SELECT id FROM users WHERE email = ?',
  [ADMIN_EMAIL],
  async (err, row) => {
    if (!row) {
      const hash = await bcrypt.hash('admin123', 10);
      db.run(
        'INSERT INTO users (name,email,password_hash,balance,is_admin) VALUES (?,?,?,?,1)',
        ['Super Admin', ADMIN_EMAIL, hash, 0]
      );
      console.log('✅ Admin account created');
    }
  }
);

// =========================
// AUTH ROUTES
// =========================
app.get('/login', (req, res) =>
  res.render('login', { messages: req.flash() })
);

app.post(
  '/login',
  passport.authenticate('local', {
    successRedirect: '/dashboard',
    failureRedirect: '/login',
    failureFlash: true,
  })
);

app.get('/logout', (req, res) => {
  req.session.adminVerified = false;
  req.logout(() => {});
  res.redirect('/');
});

app.get('/register', (req, res) =>
  res.render('register', { messages: req.flash() })
);

app.post('/register', async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    req.flash('error', 'All fields required');
    return res.redirect('/register');
  }

  const hash = await bcrypt.hash(password, 10);

  db.run(
    'INSERT INTO users (name,email,password_hash,balance,is_admin) VALUES (?,?,?,?,0)',
    [name, email, hash, 0],
    (err) => {
      if (err) {
        req.flash('error', 'Email already registered');
        return res.redirect('/register');
      }
      req.flash('success', 'Account created. Please log in.');
      res.redirect('/login');
    }
  );
});

// =========================
// MAIN ROUTES
// =========================
app.get('/', (req, res) =>
  res.render('index', { user: req.user })
);

app.get('/dashboard', ensureAuthenticated, (req, res) => {
  db.all(
    'SELECT * FROM bets WHERE user_id = ? ORDER BY created_at DESC',
    [req.user.id],
    (err, bets) => {
      db.all(
        'SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC',
        [req.user.id],
        (err2, txs) => {
          res.render('dashboard', {
            user: req.user,
            bets,
            txs,
          });
        }
      );
    }
  );
});



// =========================
// ADMIN ROUTES
// =========================
app.get(
  '/admin',
  ensureAuthenticated,
  ensureAdmin,
  ensureAdminPanelAccess,
  (req, res) => {

    db.all(
      'SELECT id, name, email, balance, is_admin FROM users',
      [],
      (err, users) => {
        if (err) return res.status(500).send('Users DB error');

        db.all(
          'SELECT * FROM transactions ORDER BY created_at DESC',
          [],
          (err2, txs) => {
            if (err2) return res.status(500).send('Transactions DB error');

            db.all(
              'SELECT * FROM bets ORDER BY created_at DESC',
              [],
              (err3, bets) => {
                if (err3) return res.status(500).send('Bets DB error');

                res.render('admin', {
                  user: req.user,
                  users,
                  txs,
                  bets
                });
              }
            );
          }
        );
      }
    );
  }
);

// =========================
// ADMIN AUTH ROUTES
// =========================
app.get('/admin-auth', ensureAuthenticated, ensureAdmin, (req, res) => {
  res.render('admin-auth', { messages: req.flash() });
});

app.post('/admin-auth', ensureAuthenticated, ensureAdmin, (req, res) => {
  const { password } = req.body;

  if (password === ADMIN_PANEL_PASSWORD) {
    req.session.adminVerified = true;
    return res.redirect('/admin');
  }

  req.flash('error', 'Invalid admin panel password');
  res.redirect('/admin-auth');
});


app.post('/admin-auth', ensureAuthenticated, ensureAdmin, (req, res) => {
  console.log('ADMIN AUTH HIT');
  console.log(req.body);

  const { password } = req.body;

  if (password === ADMIN_PANEL_PASSWORD) {
    req.session.adminVerified = true;
    return res.redirect('/admin');
  }

  req.flash('error', 'Invalid admin panel password');
  res.redirect('/admin-auth');
});


// =========================
// BETTING
// =========================
app.get('/bet', ensureAuthenticated, (req, res) =>
  res.render('bet', { user: req.user })
);

app.post('/bet', ensureAuthenticated, (req, res) => {
  const dow = manilaNow().day();
  if (dow === 0 || dow === 6) {
    req.flash('error', 'Bets allowed Monday–Friday only');
    return res.redirect('/bet');
  }

  const nums = (req.body.numbers || '')
    .split(',')
    .map(Number)
    .filter(n => !isNaN(n));

  if (nums.length !== 6 || new Set(nums).size !== 6) {
    req.flash('error', 'Choose 6 unique numbers (1–50)');
    return res.redirect('/bet');
  }

  const price = 20;

  db.get(
    'SELECT balance FROM users WHERE id = ?',
    [req.user.id],
    (err, row) => {
      if (row.balance < price) {
        req.flash('error', 'Insufficient balance');
        return res.redirect('/topup');
      }

      db.run(
        'UPDATE users SET balance = balance - ? WHERE id = ?',
        [price, req.user.id],
        () => {
          db.run(
            'INSERT INTO bets (user_id,numbers,amount,status,created_at) VALUES (?,?,?,?,?)',
            [
              req.user.id,
              nums.join(','),
              price,
              'PENDING',
              new Date().toISOString(),
            ],
            () => {
              req.flash('success', 'Bet placed successfully!');
              res.redirect('/dashboard');
            }
          );
        }
      );
    }
  );
});

//Start server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
}).on('error', (err) => {
    console.error('Server failed to start:', err);
});