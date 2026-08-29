require("dotenv").config();

const express = require("express");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const jwt = require("jsonwebtoken");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const session = require("express-session");

const app = express();

// ======================================================
// CONFIG
// ======================================================

const PORT = process.env.PORT || 3000;

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

// ======================================================
// ENV CHECK
// ======================================================

if (!JWT_SECRET || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Missing required environment variables:");
  console.error("JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD");
  process.exit(1);
}

// ======================================================
// DATABASE
// ======================================================

const dbPath =
  process.env.DATABASE_PATH ||
  path.join(__dirname, "zenvoara.db");

const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ======================================================
// DATABASE TABLES
// ======================================================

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
    assigned_to INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (assigned_to)
      REFERENCES employees(id)
      ON DELETE SET NULL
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

    FOREIGN KEY (employee_id)
      REFERENCES employees(id)
      ON DELETE CASCADE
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

// ======================================================
// TASK DATABASE MIGRATION
// ======================================================

const taskColumns = db
  .prepare("PRAGMA table_info(tasks)")
  .all()
  .map(column => column.name);

if (!taskColumns.includes("assigned_to")) {
  db.prepare(
    "ALTER TABLE tasks ADD COLUMN assigned_to INTEGER"
  ).run();

  console.log("Added assigned_to column to tasks.");
}

// ======================================================
// PASSWORD SECURITY
// ======================================================

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");

  const hash = crypto
    .scryptSync(password, salt, 64)
    .toString("hex");

  return `${salt}:${hash}`;
}

function verifyPassword(password, storedPassword) {
  const parts = String(storedPassword).split(":");

  const salt = parts[0];
  const storedHash = parts[1];

  if (!salt || !storedHash) {
    return false;
  }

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

// ======================================================
// ADMIN USER
// ======================================================

const admin = db
  .prepare(
    "SELECT id FROM users WHERE email = ?"
  )
  .get(ADMIN_EMAIL);

if (!admin) {
  const passwordHash = hashPassword(ADMIN_PASSWORD);

  db.prepare(`
    INSERT INTO users
    (name, email, password, role)
    VALUES (?, ?, ?, ?)
  `).run(
    "Administrator",
    ADMIN_EMAIL,
    passwordHash,
    "owner"
  );

  console.log(
    `Admin account created for ${ADMIN_EMAIL}`
  );
}

// ======================================================
// GOOGLE AUTHENTICATION
// ======================================================

if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        callbackURL: "/auth/google/callback"
      },

      async (
        accessToken,
        refreshToken,
        profile,
        done
      ) => {
        try {
          const email =
            profile.emails &&
            profile.emails.length > 0
              ? profile.emails[0].value
              : null;

          if (!email) {
            return done(null, false);
          }

          let user = db
            .prepare(
              "SELECT * FROM users WHERE email = ?"
            )
            .get(email);

          if (!user) {
            const result = db.prepare(`
              INSERT INTO users
              (name, email, password, role)
              VALUES (?, ?, ?, ?)
            `).run(
              profile.displayName || "Google User",
              email,
              "GOOGLE_LOGIN",
              "owner"
            );

            user = db
              .prepare(
                "SELECT * FROM users WHERE id = ?"
              )
              .get(result.lastInsertRowid);
          }

          return done(null, user);
        } catch (error) {
          return done(error, null);
        }
      }
    )
  );
}

// ======================================================
// PASSPORT
// ======================================================

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser((id, done) => {
  try {
    const user = db
      .prepare(
        "SELECT * FROM users WHERE id = ?"
      )
      .get(id);

    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

// ======================================================
// MIDDLEWARE
// ======================================================

app.use(express.json());

app.use(
  session({
    secret:
      process.env.SESSION_SECRET ||
      "zenvoara-session-secret",
    resave: false,
    saveUninitialized: false
  })
);

app.use(passport.initialize());
app.use(passport.session());

app.use(
  express.static(
    path.join(__dirname, "public")
  )
);

// ======================================================
// AUTH MIDDLEWARE
// ======================================================

function auth(req, res, next) {
  const header =
    req.headers.authorization || "";

  const token =
    header.startsWith("Bearer ")
      ? header.substring(7)
      : null;

  if (!token) {
    return res.status(401).json({
      error: "Authentication required"
    });
  }

  try {
    req.user = jwt.verify(
      token,
      JWT_SECRET
    );

    next();
  } catch {
    return res.status(401).json({
      error:
        "Session expired. Please sign in again."
    });
  }
}

// ======================================================
// GOOGLE LOGIN
// ======================================================

app.get(
  "/auth/google",
  passport.authenticate(
    "google",
    {
      scope: ["profile", "email"]
    }
  )
);

app.get(
  "/auth/google/callback",
  passport.authenticate(
    "google",
    {
      session: false,
      failureRedirect:
        "/auth/google/failure"
    }
  ),

  (req, res) => {
    const token = jwt.sign(
      {
        id: req.user.id,
        email: req.user.email,
        name: req.user.name,
        role: req.user.role
      },
      JWT_SECRET,
      {
        expiresIn: "8h"
      }
    );

    res.redirect(
      `/?google_token=${token}`
    );
  }
);

app.get(
  "/auth/google/failure",
  (req, res) => {
    res.status(401).send(
      "Google authentication failed. Check the Terminal."
    );
  }
);

// ======================================================
// NORMAL LOGIN
// ======================================================

app.post(
  "/api/auth/login",
  (req, res) => {
    const {
      email,
      password
    } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        error:
          "Email and password are required."
      });
    }

    const user = db
      .prepare(
        "SELECT * FROM users WHERE email = ?"
      )
      .get(email.trim());

    if (
      !user ||
      !verifyPassword(
        password,
        user.password
      )
    ) {
      return res.status(401).json({
        error:
          "Invalid email or password."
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
  }
);

// ======================================================
// CURRENT USER
// ======================================================

app.get(
  "/api/auth/me",
  auth,
  (req, res) => {
    res.json({
      user: req.user
    });
  }
);

// ======================================================
// DEMO EMPLOYEES
// ======================================================

const employeeCount = db
  .prepare(
    "SELECT COUNT(*) AS count FROM employees"
  )
  .get().count;

if (employeeCount === 0) {
  const addEmployee = db.prepare(`
    INSERT INTO employees
    (
      first_name,
      last_name,
      email,
      department,
      position,
      status
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const employees = [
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
  ];

  employees.forEach(employee => {
    addEmployee.run(...employee);
  });
}

// ======================================================
// DEMO TASKS
// ======================================================

const taskCount = db
  .prepare(
    "SELECT COUNT(*) AS count FROM tasks"
  )
  .get().count;

if (taskCount === 0) {
  const employees = db
    .prepare(`
      SELECT id
      FROM employees
      ORDER BY id
    `)
    .all();

  const addTask = db.prepare(`
    INSERT INTO tasks
    (
      title,
      department,
      priority,
      status,
      due_date,
      assigned_to
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  addTask.run(
    "Update company website",
    "Marketing",
    "High",
    "Completed",
    "2026-08-25",
    employees[0]
      ? employees[0].id
      : null
  );

  addTask.run(
    "Prepare monthly report",
    "Finance",
    "Medium",
    "In Progress",
    "2026-08-28",
    employees[1]
      ? employees[1].id
      : null
  );

  addTask.run(
    "Review landing page",
    "Design",
    "Medium",
    "Pending",
    "2026-08-29",
    employees[2]
      ? employees[2].id
      : null
  );

  addTask.run(
    "Client onboarding",
    "Sales",
    "Low",
    "Pending",
    "2026-09-01",
    employees[3]
      ? employees[3].id
      : null
  );
}

// ======================================================
// FIX TASK ASSIGNMENTS
// ======================================================

const employeeIds = db
  .prepare(`
    SELECT id
    FROM employees
    ORDER BY id
  `)
  .all();

const tasksToAssign = db
  .prepare(`
    SELECT id
    FROM tasks
    WHERE assigned_to IS NULL
    ORDER BY id
  `)
  .all();

tasksToAssign.forEach((task, index) => {
  const employee =
    employeeIds[index % employeeIds.length];

  if (employee) {
    db.prepare(`
      UPDATE tasks
      SET assigned_to = ?
      WHERE id = ?
    `).run(
      employee.id,
      task.id
    );
  }
});

console.log("Task assignments fixed.");

const checkTasks = db
  .prepare(`
    SELECT
      id,
      title,
      assigned_to
    FROM tasks
    ORDER BY id DESC
  `)
  .all();

console.log("TASKS:", checkTasks);

// ======================================================
// DEMO PROJECTS
// ======================================================

const projectCount = db
  .prepare(
    "SELECT COUNT(*) AS count FROM projects"
  )
  .get().count;

if (projectCount === 0) {
  const addProject = db.prepare(`
    INSERT INTO projects
    (
      name,
      client,
      status,
      progress
    )
    VALUES (?, ?, ?, ?)
  `);

  const projects = [
    [
      "ZENVOARA Website",
      "Internal",
      "Active",
      75
    ],
    [
      "Brand Identity",
      "Nova Labs",
      "Active",
      60
    ],
    [
      "Mobile Dashboard",
      "Apex",
      "Planning",
      20
    ]
  ];

  projects.forEach(project => {
    addProject.run(...project);
  });
}

// ======================================================
// DASHBOARD
// ======================================================

app.get(
  "/api/dashboard",
  auth,
  (req, res) => {
    try {
      const employees = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM employees
          WHERE status = 'Active'
        `)
        .get().count;

      const activeTasks = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM tasks
          WHERE status IN
          ('Pending', 'In Progress')
        `)
        .get().count;

      const projects = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM projects
        `)
        .get().count;

      const requests = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM requests
          WHERE status = 'Pending'
        `)
        .get().count;

      const tasks = db
        .prepare(`
          SELECT
            tasks.*,

            employees.first_name || ' ' ||
            employees.last_name
            AS assigned_to_name

          FROM tasks

          LEFT JOIN employees
            ON employees.id = tasks.assigned_to

          ORDER BY tasks.created_at DESC

          LIMIT 5
        `)
        .all();

      const attendanceTotal = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM attendance
        `)
        .get().count;

      const present = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM attendance
          WHERE status = 'Present'
        `)
        .get().count;

      const attendanceRate =
        attendanceTotal > 0
          ? Math.round(
              (present / attendanceTotal) * 100
            )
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
    } catch (error) {
      console.error(error);

      res.status(500).json({
        error:
          "Could not load dashboard."
      });
    }
  }
);

// ======================================================
// RESOURCES
// ======================================================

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
      "assigned_to",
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

// ======================================================
// RESOURCE API
// ======================================================

Object.entries(resources).forEach(
  ([resource, config]) => {

    // ==================================================
    // GET
    // ==================================================

    app.get(
      `/api/${resource}`,
      auth,
      (req, res) => {
        try {
          let rows;

          if (resource === "tasks") {
            rows = db
              .prepare(`
                SELECT
                  tasks.*,

                  employees.first_name || ' ' ||
                  employees.last_name
                  AS assigned_to_name

                FROM tasks

                LEFT JOIN employees
                  ON employees.id =
                     tasks.assigned_to

                ORDER BY tasks.id DESC
              `)
              .all();
          } else {
            rows = db
              .prepare(`
                SELECT *
                FROM ${config.table}
                ORDER BY id DESC
              `)
              .all();
          }

          res.json(rows);
        } catch (error) {
          console.error(error);

          res.status(500).json({
            error:
              "Could not load records."
          });
        }
      }
    );

    // ==================================================
    // POST
    // ==================================================

    app.post(
      `/api/${resource}`,
      auth,
      (req, res) => {
        try {
          const data = req.body || {};

          // ============================================
          // TASK CREATION
          // ============================================

          if (resource === "tasks") {
            let assignedTo =
              data.assigned_to ??
              data.assignedTo ??
              data.employee_id ??
              data.employeeId ??
              null;

            if (
              assignedTo &&
              typeof assignedTo === "object"
            ) {
              assignedTo = assignedTo.id;
            }

            if (
              assignedTo !== null &&
              assignedTo !== ""
            ) {
              assignedTo = Number(assignedTo);

              if (!Number.isInteger(assignedTo)) {
                return res.status(400).json({
                  error:
                    "Invalid employee."
                });
              }

              const employee = db
                .prepare(`
                  SELECT id
                  FROM employees
                  WHERE id = ?
                `)
                .get(assignedTo);

              if (!employee) {
                return res.status(400).json({
                  error:
                    "Selected employee does not exist."
                });
              }
            } else {
              assignedTo = null;
            }

            if (
              !data.title ||
              !String(data.title).trim()
            ) {
              return res.status(400).json({
                error:
                  "Task title is required."
              });
            }

            const result = db
              .prepare(`
                INSERT INTO tasks
                (
                  title,
                  department,
                  priority,
                  status,
                  due_date,
                  assigned_to
                )
                VALUES (?, ?, ?, ?, ?, ?)
              `)
              .run(
                String(data.title).trim(),
                data.department ?? null,
                data.priority ?? "Medium",
                data.status ?? "Pending",
                data.due_date ??
                  data.dueDate ??
                  null,
                assignedTo
              );

            const created = db
              .prepare(`
                SELECT
                  tasks.*,

                  employees.first_name || ' ' ||
                  employees.last_name
                  AS assigned_to_name

                FROM tasks

                LEFT JOIN employees
                  ON employees.id =
                     tasks.assigned_to

                WHERE tasks.id = ?
              `)
              .get(
                result.lastInsertRowid
              );

            return res
              .status(201)
              .json(created);
          }

          // ============================================
          // OTHER RESOURCES
          // ============================================

          const values = config.fields.map(
            field => data[field] ?? null
          );

          const placeholders = config.fields
            .map(() => "?")
            .join(", ");

          const statement = db.prepare(`
            INSERT INTO ${config.table}
            (${config.fields.join(", ")})
            VALUES (${placeholders})
          `);

          const result = statement.run(
            ...values
          );

          const created = db
            .prepare(`
              SELECT *
              FROM ${config.table}
              WHERE id = ?
            `)
            .get(
              result.lastInsertRowid
            );

          res.status(201).json(created);

        } catch (error) {
          console.error(error);

          res.status(500).json({
            error:
              "Could not create record."
          });
        }
      }
    );

    // ==================================================
    // PUT
    // ==================================================

    app.put(
      `/api/${resource}/:id`,
      auth,
      (req, res) => {
        try {
          const data = req.body || {};

          // ============================================
          // TASK UPDATE
          // ============================================

          if (resource === "tasks") {
            let assignedTo =
              data.assigned_to ??
              data.assignedTo ??
              data.employee_id ??
              data.employeeId ??
              null;

            if (
              assignedTo &&
              typeof assignedTo === "object"
            ) {
              assignedTo = assignedTo.id;
            }

            if (
              assignedTo !== null &&
              assignedTo !== ""
            ) {
              assignedTo = Number(assignedTo);

              if (!Number.isInteger(assignedTo)) {
                return res.status(400).json({
                  error:
                    "Invalid employee."
                });
              }

              const employee = db
                .prepare(`
                  SELECT id
                  FROM employees
                  WHERE id = ?
                `)
                .get(assignedTo);

              if (!employee) {
                return res.status(400).json({
                  error:
                    "Selected employee does not exist."
                });
              }
            } else {
              assignedTo = null;
            }

            const result = db
              .prepare(`
                UPDATE tasks
                SET
                  title = ?,
                  department = ?,
                  assigned_to = ?,
                  priority = ?,
                  status = ?,
                  due_date = ?
                WHERE id = ?
              `)
              .run(
                data.title ?? "",
                data.department ?? null,
                assignedTo,
                data.priority ?? "Medium",
                data.status ?? "Pending",
                data.due_date ??
                  data.dueDate ??
                  null,
                req.params.id
              );

            if (!result.changes) {
              return res.status(404).json({
                error:
                  "Record not found."
              });
            }

            const updated = db
              .prepare(`
                SELECT
                  tasks.*,

                  employees.first_name || ' ' ||
                  employees.last_name
                  AS assigned_to_name

                FROM tasks

                LEFT JOIN employees
                  ON employees.id =
                     tasks.assigned_to

                WHERE tasks.id = ?
              `)
              .get(req.params.id);

            return res.json(updated);
          }

          // ============================================
          // OTHER RESOURCES
          // ============================================

          const updates = config.fields
            .map(
              field => `${field} = ?`
            )
            .join(", ");

          const values = config.fields.map(
            field => data[field] ?? null
          );

          const result = db
            .prepare(`
              UPDATE ${config.table}

              SET ${updates}

              WHERE id = ?
            `)
            .run(
              ...values,
              req.params.id
            );

          if (!result.changes) {
            return res.status(404).json({
              error:
                "Record not found."
            });
          }

          const updated = db
            .prepare(`
              SELECT *
              FROM ${config.table}
              WHERE id = ?
            `)
            .get(req.params.id);

          res.json(updated);

        } catch (error) {
          console.error(error);

          res.status(500).json({
            error:
              "Could not update record."
          });
        }
      }
    );

    // ==================================================
    // DELETE
    // ==================================================

    app.delete(
      `/api/${resource}/:id`,
      auth,
      (req, res) => {
        try {
          const result = db
            .prepare(`
              DELETE FROM ${config.table}
              WHERE id = ?
            `)
            .run(req.params.id);

          if (!result.changes) {
            return res.status(404).json({
              error:
                "Record not found."
            });
          }

          res.json({
            success: true
          });

        } catch (error) {
          console.error(error);

          res.status(500).json({
            error:
              "Could not delete record."
          });
        }
      }
    );
  }
);

// ======================================================
// ANALYTICS
// ======================================================

app.get(
  "/api/analytics",
  auth,
  (req, res) => {
    try {
      const tasks = db
        .prepare(`
          SELECT
            status,
            COUNT(*) AS count
          FROM tasks
          GROUP BY status
        `)
        .all();

      const projects = db
        .prepare(`
          SELECT
            status,
            COUNT(*) AS count
          FROM projects
          GROUP BY status
        `)
        .all();

      const employees = db
        .prepare(`
          SELECT
            department,
            COUNT(*) AS count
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

    } catch (error) {
      console.error(error);

      res.status(500).json({
        error:
          "Could not load analytics."
      });
    }
  }
);

// ======================================================
// FRONTEND
// ======================================================

app.get(
  "*",
  (req, res) => {
    res.sendFile(
      path.join(
        __dirname,
        "public",
        "index.html"
      )
    );
  }
);

// ======================================================
// START SERVER
// ======================================================

app.listen(
  PORT,
  () => {
    console.log(
      `ZENVOARA running on port ${PORT}`
    );
  }
);