const express = require("express");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const jwt = require("jsonwebtoken");

const app = express();

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

if (!JWT_SECRET || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Missing required environment variables:");
  console.error("JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD");
  process.exit(1);
}

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// =========================
// DATABASE
// =========================

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "zenvoara.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT,
  department TEXT,
  position TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  department TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Pending',
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  client TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  progress INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'Scheduled',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Present',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(employee_id) REFERENCES employees(id)
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  employee TEXT,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS problems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'New',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

// =========================
// PASSWORD SECURITY
// =========================

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");

  const hash = crypto
    .scryptSync(password, salt, 64)
    .toString("hex");

  return `${salt}:${hash}`;
}

function verifyPassword(password, storedPassword) {
  const [salt, storedHash] = String(storedPassword).split(":");

  if (!salt || !storedHash) return false;

  const hash = crypto
    .scryptSync(password, salt, 64)
    .toString("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(hash, "hex"),
      Buffer.from(storedHash, "hex")
    );
  } catch {
    return false;
  }
}

// =========================
// ADMIN USER
// =========================

const admin = db
  .prepare("SELECT id FROM users WHERE email = ?")
  .get(ADMIN_EMAIL);

if (!admin) {
  const passwordHash = hashPassword(ADMIN_PASSWORD);

  db.prepare(
    "INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)"
  ).run(
    "Administrator",
    ADMIN_EMAIL,
    passwordHash,
    "owner"
  );

  console.log(`Admin account created for ${ADMIN_EMAIL}`);
}

// =========================
// DEMO DATA
// =========================

const employeeCount = db
  .prepare("SELECT COUNT(*) AS count FROM employees")
  .get().count;

if (employeeCount === 0) {
  const add = db.prepare(`
    INSERT INTO employees
    (first_name,last_name,email,department,position,status)
    VALUES (?,?,?,?,?,?)
  `);

  [
    [
      "Alex",
      "Morgan",
      "alex@zenvoara.com",
      "Marketing",
      "Marketing Manager",
      "Active"
    ],
    [
      "Sarah",
      "Lee",
      "sarah@zenvoara.com",
      "Design",
      "UI Designer",
      "Active"
    ],
    [
      "Daniel",
      "Stone",
      "daniel@zenvoara.com",
      "Development",
      "Developer",
      "Active"
    ],
    [
      "Emma",
      "Wilson",
      "emma@zenvoara.com",
      "HR",
      "HR Specialist",
      "Active"
    ]
  ].forEach(x => add.run(...x));
}

const taskCount = db
  .prepare("SELECT COUNT(*) AS count FROM tasks")
  .get().count;

if (taskCount === 0) {
  const add = db.prepare(`
    INSERT INTO tasks
    (title,department,priority,status,due_date)
    VALUES (?,?,?,?,?)
  `);

  [
    [
      "Update company website",
      "Marketing",
      "High",
      "Completed",
      "2026-08-25"
    ],
    [
      "Prepare monthly report",
      "Finance",
      "Medium",
      "In Progress",
      "2026-08-28"
    ],
    [
      "Review landing page",
      "Design",
      "Medium",
      "Pending",
      "2026-08-29"
    ],
    [
      "Client onboarding",
      "Sales",
      "Low",
      "Pending",
      "2026-09-01"
    ]
  ].forEach(x => add.run(...x));
}

const projectCount = db
  .prepare("SELECT COUNT(*) AS count FROM projects")
  .get().count;

if (projectCount === 0) {
  const add = db.prepare(`
    INSERT INTO projects
    (name,client,status,progress)
    VALUES (?,?,?,?)
  `);

  [
    ["ZENVOARA Website", "Internal", "Active", 75],
    ["Brand Identity", "Nova Labs", "Active", 60],
    ["Mobile Dashboard", "Apex", "Planning", 20]
  ].forEach(x => add.run(...x));
}

// =========================
// AUTHENTICATION
// =========================

function auth(req, res, next) {
  const header = req.headers.authorization || "";

  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      error: "Authentication required"
    });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({
      error: "Session expired. Please sign in again."
    });
  }
}

// =========================
// LOGIN
// =========================

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({
      error: "Email and password are required."
    });
  }

  const user = db
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email.trim());

  if (!user || !verifyPassword(password, user.password)) {
    return res.status(401).json({
      error: "Invalid email or password."
    });
  }

  const token = jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role
    },
    JWT_SECRET,
    {
      expiresIn: "8h"
    }
  );

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  });
});

app.get("/api/auth/me", auth, (req, res) => {
  res.json({
    user: req.user
  });
});

// =========================
// DASHBOARD
// =========================

app.get("/api/dashboard", auth, (req, res) => {
  const employees = db
    .prepare(
      "SELECT COUNT(*) count FROM employees WHERE status='Active'"
    )
    .get().count;

  const activeTasks = db
    .prepare(
      "SELECT COUNT(*) count FROM tasks WHERE status IN ('Pending','In Progress')"
    )
    .get().count;

  const projects = db
    .prepare("SELECT COUNT(*) count FROM projects")
    .get().count;

  const requests = db
    .prepare(
      "SELECT COUNT(*) count FROM requests WHERE status='Pending'"
    )
    .get().count;

  const tasks = db
    .prepare(`
      SELECT *
      FROM tasks
      ORDER BY created_at DESC
      LIMIT 5
    `)
    .all();

  const attendanceTotal = db
    .prepare("SELECT COUNT(*) count FROM attendance")
    .get().count;

  const present = db
    .prepare(
      "SELECT COUNT(*) count FROM attendance WHERE status='Present'"
    )
    .get().count;

  const attendanceRate = attendanceTotal
    ? Math.round((present / attendanceTotal) * 100)
    : 83;

  res.json({
    stats: {
      employees,
      activeTasks,
      projects,
      requests,
      attendanceRate
    },
    tasks
  });
});

// =========================
// RESOURCES
// =========================

const resources = {
  employees: {
    table: "employees",
    fields: [
      "first_name",
      "last_name",
      "email",
      "department",
      "position",
      "status"
    ]
  },

  tasks: {
    table: "tasks",
    fields: [
      "title",
      "department",
      "priority",
      "status",
      "due_date"
    ]
  },

  projects: {
    table: "projects",
    fields: [
      "name",
      "client",
      "status",
      "progress"
    ]
  },

  meetings: {
    table: "meetings",
    fields: [
      "title",
      "meeting_date",
      "location",
      "status"
    ]
  },

  requests: {
    table: "requests",
    fields: [
      "title",
      "employee",
      "status"
    ]
  },

  problems: {
    table: "problems",
    fields: [
      "title",
      "description",
      "priority",
      "status"
    ]
  },

  ideas: {
    table: "ideas",
    fields: [
      "title",
      "description",
      "status"
    ]
  },

  attendance: {
    table: "attendance",
    fields: [
      "employee_id",
      "date",
      "status"
    ]
  }
};

// =========================
// RESOURCE API
// =========================

for (const [resource, config] of Object.entries(resources)) {

  app.get(`/api/${resource}`, auth, (req, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM ${config.table} ORDER BY id DESC`
      )
      .all();

    res.json(rows);
  });

  app.post(`/api/${resource}`, auth, (req, res) => {
    const data = req.body || {};

    const values = config.fields.map(
      field => data[field] ?? ""
    );

    const placeholders = config.fields
      .map(() => "?")
      .join(",");

    const stmt = db.prepare(`
      INSERT INTO ${config.table}
      (${config.fields.join(",")})
      VALUES (${placeholders})
    `);

    const result = stmt.run(...values);

    const created = db
      .prepare(
        `SELECT * FROM ${config.table} WHERE id=?`
      )
      .get(result.lastInsertRowid);

    res.status(201).json(created);
  });

  app.put(`/api/${resource}/:id`, auth, (req, res) => {
    const data = req.body || {};

    const updates = config.fields
      .map(field => `${field}=?`)
      .join(",");

    const values = config.fields.map(
      field => data[field] ?? ""
    );

    const result = db.prepare(`
      UPDATE ${config.table}
      SET ${updates}
      WHERE id=?
    `).run(...values, req.params.id);

    if (!result.changes) {
      return res.status(404).json({
        error: "Record not found"
      });
    }

    const updated = db
      .prepare(
        `SELECT * FROM ${config.table} WHERE id=?`
      )
      .get(req.params.id);

    res.json(updated);
  });

  app.delete(`/api/${resource}/:id`, auth, (req, res) => {
    const result = db
      .prepare(
        `DELETE FROM ${config.table} WHERE id=?`
      )
      .run(req.params.id);

    if (!result.changes) {
      return res.status(404).json({
        error: "Record not found"
      });
    }

    res.json({
      success: true
    });
  });
}

// =========================
// ANALYTICS
// =========================

app.get("/api/analytics", auth, (req, res) => {

  const tasks = db
    .prepare(`
      SELECT status, COUNT(*) count
      FROM tasks
      GROUP BY status
    `)
    .all();

  const projects = db
    .prepare(`
      SELECT status, COUNT(*) count
      FROM projects
      GROUP BY status
    `)
    .all();

  const employees = db
    .prepare(`
      SELECT department, COUNT(*) count
      FROM employees
      GROUP BY department
      ORDER BY count DESC
    `)
    .all();

  res.json({
    tasks,
    projects,
    employees
  });
});

// =========================
// FRONTEND
// =========================

app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// =========================
// START SERVER
// =========================

app.listen(PORT, () => {
  console.log(
    `ZENVOARA running on port ${PORT}`
  );
});