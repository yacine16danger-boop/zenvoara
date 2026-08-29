const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

let token = localStorage.getItem("zenvoara_token");

const params = new URLSearchParams(window.location.search);
const googleToken = params.get("google_token");

if (googleToken) {
  token = googleToken;
  localStorage.setItem("zenvoara_token", googleToken);
  window.history.replaceState({}, document.title, window.location.pathname);
}

let currentUser = null;

const pageTitles = {
  dashboard: "Dashboard",
  employees: "Employees",
  tasks: "Tasks",
  projects: "Projects",
  meetings: "Meetings",
  attendance: "Attendance",
  leaves: "Leaves",
  requests: "Requests",
  problems: "Problems",
  ideas: "Ideas",
  analytics: "Analytics",
  settings: "Settings"
};

async function api(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (response.status === 401) {
    logout(false);
    throw new Error(data.error || "Session expired");
  }

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
}

function toast(message) {
  const box = document.createElement("div");
  box.className = "toast";
  box.textContent = message;

  const container = $("#toastContainer");

  if (container) {
    container.appendChild(box);
    setTimeout(() => box.remove(), 3000);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function initials(first, last) {
  return `${String(first || "")[0] || ""}${String(last || "")[0] || ""}`.toUpperCase();
}


// =========================
// BOOT
// =========================

async function boot() {
  bindLogin();

  if (!token) {
    showLogin();
    return;
  }

  try {
    const result = await api("/api/auth/me");

    currentUser = result.user;

    showApp();

    await navigate("dashboard");

  } catch {
    showLogin();
  }
}


// =========================
// LOGIN
// =========================

function bindLogin() {
  const loginForm = $("#loginForm");

  if (!loginForm) {
    console.error("loginForm not found");
    return;
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = $("#loginEmail").value.trim();
    const password = $("#loginPassword").value;

    const error = $("#loginError");
    const button = $(".login-button");

    error.textContent = "";

    button.disabled = true;
    button.style.opacity = ".7";

    try {
      const result = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password
        })
      });

      token = result.token;
      currentUser = result.user;

      localStorage.setItem("zenvoara_token", token);

      showApp();

      await navigate("dashboard");

      toast("Welcome back to ZENVOARA.");

    } catch (err) {
      console.error("Login error:", err);
      error.textContent = err.message;

    } finally {
      button.disabled = false;
      button.style.opacity = "1";
    }
  });


  // GOOGLE LOGIN

  const googleButton = $("#googleSignIn");

  if (googleButton) {
    googleButton.addEventListener("click", () => {
      window.location.href = "/auth/google";
    });
  }


  // PASSWORD SHOW / HIDE

  const togglePassword = $("#togglePassword");

  if (togglePassword) {
    togglePassword.addEventListener("click", () => {

      const input = $("#loginPassword");

      input.type =
        input.type === "password"
          ? "text"
          : "password";

      togglePassword.textContent =
        input.type === "password"
          ? "Show"
          : "Hide";
    });
  }
}


// =========================
// LOGIN / APP DISPLAY
// =========================

function showLogin() {
  const loginScreen = $("#loginScreen");
  const app = $("#app");

  if (loginScreen) {
    loginScreen.classList.remove("hidden");
  }

  if (app) {
    app.classList.add("hidden");
  }
}

function showApp() {
  const loginScreen = $("#loginScreen");
  const app = $("#app");

  if (loginScreen) {
    loginScreen.classList.add("hidden");
  }

  if (app) {
    app.classList.remove("hidden");
  }

  if (currentUser) {

    if ($("#userName")) {
      $("#userName").textContent = currentUser.name;
    }

    if ($("#userRole")) {
      $("#userRole").textContent =
        currentUser.role === "owner"
          ? "Company Owner"
          : currentUser.role;
    }
  }

  bindApp();
}


// =========================
// APP EVENTS
// =========================

let appBound = false;

function bindApp() {

  if (appBound) {
    return;
  }

  appBound = true;


  const mobileMenu = $("#mobileMenu");

  if (mobileMenu) {
    mobileMenu.addEventListener("click", () => {

      $("#sidebar").classList.toggle("open");
      $("#overlay").classList.toggle("show");

    });
  }


  const overlay = $("#overlay");

  if (overlay) {
    overlay.addEventListener("click", closeSidebar);
  }


  $$(".nav-item[data-page]").forEach((btn) => {

    btn.addEventListener("click", () => {
      navigate(btn.dataset.page);
    });

  });


  const logoutButton = $("#logoutButton");

  if (logoutButton) {
    logoutButton.addEventListener("click", () => {
      logout(true);
    });
  }


  const searchButton = $("#searchButton");

  if (searchButton) {
    searchButton.addEventListener("click", () => {
      toast("Use the search field inside each section.");
    });
  }


  const notificationButton = $("#notificationButton");

  if (notificationButton) {
    notificationButton.addEventListener("click", () => {
      navigate("requests");
    });
  }
}


function closeSidebar() {

  if ($("#sidebar")) {
    $("#sidebar").classList.remove("open");
  }

  if ($("#overlay")) {
    $("#overlay").classList.remove("show");
  }
}


// =========================
// LOGOUT
// =========================

function logout(showMessage = true) {

  token = null;
  currentUser = null;

  localStorage.removeItem("zenvoara_token");

  showLogin();

  if (showMessage && $("#loginError")) {
    $("#loginError").textContent =
      "You have been signed out.";
  }
}


// =========================
// NAVIGATION
// =========================

async function navigate(page) {

  if (!pageTitles[page]) {
    page = "dashboard";
  }

  if ($("#pageTitle")) {
    $("#pageTitle").textContent = pageTitles[page];
  }

  $$(".nav-item[data-page]").forEach((btn) => {

    btn.classList.toggle(
      "active",
      btn.dataset.page === page
    );

  });

  closeSidebar();

  try {

    if (page === "dashboard") {
      return renderDashboard();
    }

    if (page === "employees") {
      return renderResource("employees");
    }

    if (page === "tasks") {
      return renderResource("tasks");
    }

    if (page === "projects") {
      return renderResource("projects");
    }

    if (page === "meetings") {
      return renderResource("meetings");
    }

    if (page === "attendance") {
      return renderResource("attendance");
    }

    if (page === "requests") {
      return renderResource("requests");
    }

    if (page === "problems") {
      return renderResource("problems");
    }

    if (page === "ideas") {
      return renderResource("ideas");
    }

    if (page === "leaves") {
      return renderLeaves();
    }

    if (page === "analytics") {
      return renderAnalytics();
    }

    if (page === "settings") {
      return renderSettings();
    }

  } catch (err) {

    $("#pageContent").innerHTML = `
      <div class="page-card">
        <div class="empty">
          ${escapeHtml(err.message)}
        </div>
      </div>
    `;
  }
}


// =========================
// DASHBOARD
// =========================

async function renderDashboard() {

  const data = await api("/api/dashboard");

  if ($("#requestCount")) {
    $("#requestCount").textContent =
      data.stats.requests;
  }


  const taskRows = data.tasks.length

    ? data.tasks.map((t) => `

      <div class="task-row">

        <div class="task-check ${
          t.status === "Completed"
            ? "completed"
            : ""
        }">

          ${
            t.status === "Completed"
              ? "✓"
              : ""
          }

        </div>

        <div class="task-info">

          <div class="task-title">
            ${escapeHtml(t.title)}
          </div>

          <div class="task-meta">

            ${escapeHtml(t.department || "General")}
            ·
            ${escapeHtml(t.due_date || "No due date")}

            ${
              t.assigned_to_name
                ? ` · ${escapeHtml(t.assigned_to_name)}`
                : ""
            }

          </div>

        </div>

        <span class="badge ${
          t.status === "Completed"
            ? "badge-success"
            : t.status === "In Progress"
              ? "badge-warning"
              : ""
        }">

          ${escapeHtml(t.status)}

        </span>

      </div>

    `).join("")

    : `<div class="empty">No tasks yet.</div>`;


  $("#pageContent").innerHTML = `

    <div class="stats-grid">

      ${statCard(
        "EMPLOYEES",
        data.stats.employees,
        "♙",
        "+ Team"
      )}

      ${statCard(
        "ACTIVE TASKS",
        data.stats.activeTasks,
        "✓",
        "Live"
      )}

      ${statCard(
        "PROJECTS",
        data.stats.projects,
        "▣",
        "Tracked"
      )}

      ${statCard(
        "PENDING REQUESTS",
        data.stats.requests,
        "✉",
        data.stats.requests
          ? "Needs attention"
          : "All clear",
        "orange"
      )}

    </div>


    <div class="dashboard-grid">

      <div class="panel">

        <div class="panel-header">

          <div>

            <div class="panel-title">
              Recent Tasks
            </div>

            <div class="panel-description">
              Live data from your database
            </div>

          </div>

          <button
            class="text-button"
            onclick="navigate('tasks')"
          >
            View all
          </button>

        </div>

        ${taskRows}

      </div>


      <div class="panel">

        <div class="panel-header">

          <div>

            <div class="panel-title">
              Attendance
            </div>

            <div class="panel-description">
              Team attendance overview
            </div>

          </div>

        </div>


        <div class="attendance-circle-wrapper">

          <div
            class="attendance-circle"
            style="--rate:${data.stats.attendanceRate}%"
          >

            <strong>
              ${data.stats.attendanceRate}%
            </strong>

          </div>

          <div class="attendance-info">

            Current rate

            <strong>
              ${data.stats.attendanceRate}%
            </strong>

          </div>

        </div>


        <div class="attendance-line">

          <span>Employees</span>

          <strong>
            ${data.stats.employees}
          </strong>

        </div>


        <div class="attendance-line">

          <span>Active tasks</span>

          <strong>
            ${data.stats.activeTasks}
          </strong>

        </div>

      </div>

    </div>


    <div class="activity-grid">

      <div class="panel">

        <div class="panel-title">
          Quick Actions
        </div>


        <div class="activity">

          <div class="activity-icon">
            ♙
          </div>

          <div class="activity-text">

            <button
              class="text-button"
              onclick="openResourceModal('employees')"
            >
              Add employee
            </button>

            <div class="activity-time">
              Create a team member
            </div>

          </div>

        </div>


        <div class="activity">

          <div class="activity-icon">
            ✓
          </div>

          <div class="activity-text">

            <button
              class="text-button"
              onclick="openResourceModal('tasks')"
            >
              Create task
            </button>

            <div class="activity-time">
              Assign work to your team
            </div>

          </div>

        </div>

      </div>


      <div class="panel">

        <div class="panel-title">
          System status
        </div>


        <div class="activity">

          <div class="activity-icon">
            ●
          </div>

          <div class="activity-text">

            Database connected

            <div class="activity-time">
              SQLite · persistent storage
            </div>

          </div>

        </div>


        <div class="activity">

          <div class="activity-icon">
            ↗
          </div>

          <div class="activity-text">

            API connected

            <div class="activity-time">
              Authenticated session active
            </div>

          </div>

        </div>

      </div>

    </div>
  `;
}


function statCard(
  name,
  number,
  icon,
  change,
  cls = "green"
) {

  return `

    <div class="stat-card">

      <div class="stat-header">

        <span class="stat-name">
          ${name}
        </span>

        <div class="stat-icon">
          ${icon}
        </div>

      </div>

      <div class="stat-number">
        ${number}
      </div>

      <span class="stat-change ${cls}">
        ${escapeHtml(change)}
      </span>

    </div>

  `;
}


// =========================
// RESOURCE CONFIG
// =========================

const resourceConfig = {

  employees: {

    title: "Employees",

    description:
      "Manage your company team.",

    button: "Add Employee",

    columns: [
      "Name",
      "Department",
      "Position",
      "Status"
    ],

    fields: [

      ["first_name", "First Name", "text"],

      ["last_name", "Last Name", "text"],

      ["email", "Email", "email"],

      ["department", "Department", "text"],

      ["position", "Position", "text"],

      [
        "status",
        "Status",
        "select",
        ["Active", "Inactive"]
      ]

    ],

    row: (r) => `

      <div class="person">

        <div class="person-avatar">

          ${initials(
            r.first_name,
            r.last_name
          )}

        </div>

        <span>

          ${escapeHtml(r.first_name)}
          ${escapeHtml(r.last_name)}

        </span>

      </div>

    `,

    cells: (r) => [

      r.department,

      r.position,

      `<span class="badge ${
        r.status === "Active"
          ? "badge-success"
          : "badge-danger"
      }">
        ${escapeHtml(r.status)}
      </span>`

    ]

  },


  // =========================
  // TASKS
  // =========================

  tasks: {

    title: "Tasks",

    description:
      "Create and manage team tasks.",

    button: "Create Task",

    columns: [
      "Task",
      "Department",
      "Assigned To",
      "Priority",
      "Status",
      "Due"
    ],

    fields: [

      ["title", "Title", "text"],

      ["department", "Department", "text"],

      [
        "assigned_to",
        "Assign to",
        "employee"
      ],

      [
        "priority",
        "Priority",
        "select",
        ["Low", "Medium", "High"]
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Pending",
          "In Progress",
          "Completed"
        ]
      ],

      [
        "due_date",
        "Due Date",
        "date"
      ]

    ],

    row: (r) =>
      escapeHtml(r.title),

    cells: (r) => [

      r.department || "General",

      escapeHtml(
        r.assigned_to_name || "Unassigned"
      ),

      `<span class="badge ${
        r.priority === "High"
          ? "badge-danger"
          : r.priority === "Low"
            ? "badge-success"
            : "badge-warning"
      }">
        ${escapeHtml(r.priority)}
      </span>`,

      `<span class="badge">
        ${escapeHtml(r.status)}
      </span>`,

      r.due_date || "—"

    ]

  },


  // =========================
  // PROJECTS
  // =========================

  projects: {

    title: "Projects",

    description:
      "Track your company's projects.",

    button: "New Project",

    columns: [
      "Project",
      "Client",
      "Status",
      "Progress"
    ],

    fields: [

      [
        "name",
        "Project Name",
        "text"
      ],

      [
        "client",
        "Client",
        "text"
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Planning",
          "Active",
          "Completed"
        ]
      ],

      [
        "progress",
        "Progress %",
        "number"
      ]

    ],

    row: (r) =>
      escapeHtml(r.name),

    cells: (r) => [

      r.client || "Internal",

      `<span class="badge">
        ${escapeHtml(r.status)}
      </span>`,

      `

      <div style="min-width:100px">

        <strong>
          ${Number(r.progress) || 0}%
        </strong>

        <div class="progress">

          <span
            style="width:${Math.max(
              0,
              Math.min(
                100,
                Number(r.progress) || 0
              )
            )}%"
          ></span>

        </div>

      </div>

      `

    ]

  },


  // =========================
  // MEETINGS
  // =========================

  meetings: {

    title: "Meetings",

    description:
      "Manage upcoming company meetings.",

    button: "New Meeting",

    columns: [
      "Meeting",
      "Date",
      "Location",
      "Status"
    ],

    fields: [

      ["title", "Title", "text"],

      [
        "meeting_date",
        "Date",
        "datetime-local"
      ],

      [
        "location",
        "Location",
        "text"
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Scheduled",
          "Completed",
          "Cancelled"
        ]
      ]

    ],

    row: (r) =>
      escapeHtml(r.title),

    cells: (r) => [

      r.meeting_date
        ? new Date(
            r.meeting_date
          ).toLocaleString()
        : "—",

      escapeHtml(
        r.location || "Online"
      ),

      `<span class="badge">
        ${escapeHtml(r.status)}
      </span>`

    ]

  },


  // =========================
  // ATTENDANCE
  // =========================

  attendance: {

    title: "Attendance",

    description:
      "Record employee attendance.",

    button: "Record Attendance",

    columns: [
      "Employee",
      "Date",
      "Status"
    ],

    fields: [

      [
        "employee_id",
        "Employee ID",
        "number"
      ],

      [
        "date",
        "Date",
        "date"
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Present",
          "Absent",
          "Late",
          "Leave"
        ]
      ]

    ],

    row: (r) =>
      `Employee #${escapeHtml(
        r.employee_id
      )}`,

    cells: (r) => [

      r.date,

      `<span class="badge ${
        r.status === "Present"
          ? "badge-success"
          : r.status === "Absent"
            ? "badge-danger"
            : "badge-warning"
      }">
        ${escapeHtml(r.status)}
      </span>`

    ]

  },


  // =========================
  // REQUESTS
  // =========================

  requests: {

    title: "Requests",

    description:
      "Review employee requests.",

    button: "New Request",

    columns: [
      "Request",
      "Employee",
      "Status"
    ],

    fields: [

      ["title", "Request", "text"],

      [
        "employee",
        "Employee",
        "text"
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Pending",
          "Approved",
          "Rejected"
        ]
      ]

    ],

    row: (r) =>
      escapeHtml(r.title),

    cells: (r) => [

      r.employee || "—",

      `<span class="badge ${
        r.status === "Approved"
          ? "badge-success"
          : r.status === "Rejected"
            ? "badge-danger"
            : "badge-warning"
      }">
        ${escapeHtml(r.status)}
      </span>`

    ]

  },


  // =========================
  // PROBLEMS
  // =========================

  problems: {

    title: "Problems",

    description:
      "Track problems reported by employees.",

    button: "Report Problem",

    columns: [
      "Problem",
      "Priority",
      "Status"
    ],

    fields: [

      ["title", "Title", "text"],

      [
        "description",
        "Description",
        "textarea"
      ],

      [
        "priority",
        "Priority",
        "select",
        [
          "Low",
          "Medium",
          "High"
        ]
      ],

      [
        "status",
        "Status",
        "select",
        [
          "Open",
          "In Progress",
          "Resolved"
        ]
      ]

    ],

    row: (r) =>
      escapeHtml(r.title),

    cells: (r) => [

      `<span class="badge ${
        r.priority === "High"
          ? "badge-danger"
          : "badge-warning"
      }">
        ${escapeHtml(r.priority)}
      </span>`,

      `<span class="badge">
        ${escapeHtml(r.status)}
      </span>`

    ]

  },


  // =========================
  // IDEAS
  // =========================

  ideas: {

    title: "Ideas",

    description:
      "Collect and manage company ideas.",

    button: "Submit Idea",

    columns: [
      "Idea",
      "Description",
      "Status"
    ],

    fields: [

      ["title", "Title", "text"],

      [
        "description",
        "Description",
        "textarea"
      ],

      [
        "status",
        "Status",
        "select",
        [
          "New",
          "Reviewing",
          "Accepted",
          "Rejected"
        ]
      ]

    ],

    row: (r) =>
      escapeHtml(r.title),

    cells: (r) => [

      escapeHtml(
        r.description || "—"
      ),

      `<span class="badge">
        ${escapeHtml(r.status)}
      </span>`

    ]

  }

};


// =========================
// RENDER RESOURCE
// =========================

async function renderResource(resource) {

  const cfg = resourceConfig[resource];

  const rows = await api(
    `/api/${resource}`
  );

  if (
    resource === "requests" &&
    $("#requestCount")
  ) {

    $("#requestCount").textContent =
      rows.filter(
        x => x.status === "Pending"
      ).length;

  }


  $("#pageContent").innerHTML = `

    <div class="page-card">

      <div class="page-header">

        <div>

          <h2>
            ${cfg.title}
          </h2>

          <p>
            ${cfg.description}
          </p>

        </div>

        <button
          class="primary-button"
          onclick="openResourceModal('${resource}')"
        >
          + ${cfg.button}
        </button>

      </div>


      <input
        class="search-bar"
        id="tableSearch"
        placeholder="Search ${cfg.title.toLowerCase()}..."
      >


      <div class="table-wrapper">

        <table>

          <thead>

            <tr>

              ${cfg.columns
                .map(
                  c => `<th>${c}</th>`
                )
                .join("")}

              <th>
                Actions
              </th>

            </tr>

          </thead>


          <tbody id="resourceRows">

            ${
              rows.length

                ? rows
                    .map(r =>
                      resourceRow(
                        resource,
                        r
                      )
                    )
                    .join("")

                : `

                  <tr>

                    <td
                      colspan="${
                        cfg.columns.length + 1
                      }"
                    >

                      <div class="empty">
                        No records yet.
                      </div>

                    </td>

                  </tr>

                `
            }

          </tbody>

        </table>

      </div>

    </div>

  `;


  $("#tableSearch").addEventListener(
    "input",
    (e) => {

      const q =
        e.target.value.toLowerCase();

      $$("#resourceRows tr").forEach(
        (row) => {

          row.style.display =
            row.textContent
              .toLowerCase()
              .includes(q)
              ? ""
              : "none";

        }
      );

    }
  );
}


// =========================
// RESOURCE ROW
// =========================

function resourceRow(resource, r) {

  const cfg =
    resourceConfig[resource];

  return `

    <tr>

      <td>
        ${cfg.row(r)}
      </td>

      ${cfg.cells(r)
        .map(
          c => `<td>${c}</td>`
        )
        .join("")}

      <td>

        <button
          class="action-button"
          onclick='openResourceModal(
            "${resource}",
            ${JSON.stringify(r).replaceAll(
              "'",
              "&#39;"
            )}
          )'
        >
          Edit
        </button>


        <button
          class="action-button"
          onclick="deleteResource(
            '${resource}',
            ${r.id}
          )"
        >
          Delete
        </button>

      </td>

    </tr>

  `;
}


// =========================
// DELETE
// =========================

async function deleteResource(
  resource,
  id
) {

  if (!confirm(
    "Delete this record?"
  )) {
    return;
  }

  try {

    await api(
      `/api/${resource}/${id}`,
      {
        method: "DELETE"
      }
    );

    toast("Record deleted.");

    await renderResource(
      resource
    );

  } catch (err) {

    toast(err.message);

  }
}


// =========================
// MODAL
// =========================

async function openResourceModal(
  resource,
  record = null
) {

  const cfg =
    resourceConfig[resource];

  $("#modalBackground")
    .classList.add("show");


  // GET EMPLOYEES FOR TASK ASSIGNMENT

  let employees = [];

  if (
    resource === "tasks"
  ) {

    try {

      employees =
        await api("/api/employees");

    } catch (err) {

      toast(
        "Could not load employees."
      );

      closeModal();

      return;
    }

  }


  $("#modal").innerHTML = `

    <h2>
      ${
        record
          ? "Edit"
          : cfg.button
      }
    </h2>


    <p class="modal-description">
      ${cfg.description}
    </p>


    <form
      id="resourceForm"
      class="form-grid"
    >

      ${cfg.fields
        .map(
          ([key, label, type, options]) => {

            let fieldHtml = "";


            // EMPLOYEE SELECT

            if (
              type === "employee"
            ) {

              fieldHtml = `

                <select
                  name="${key}"
                  required
                >

                  <option value="">
                    Select employee
                  </option>

                  ${employees
                    .map(
                      employee => `

                        <option
                          value="${employee.id}"
                          ${
                            String(
                              record?.[key] ?? ""
                            ) ===
                            String(
                              employee.id
                            )
                              ? "selected"
                              : ""
                          }
                        >

                          ${escapeHtml(
                            employee.first_name
                          )}
                          ${escapeHtml(
                            employee.last_name
                          )}

                        </option>

                      `
                    )
                    .join("")}

                </select>

              `;

            }

            else if (
              type === "select"
            ) {

              fieldHtml = `

                <select
                  name="${key}"
                  required
                >

                  ${options
                    .map(
                      o => `

                        <option
                          value="${escapeHtml(o)}"
                          ${
                            record?.[key] === o
                              ? "selected"
                              : ""
                          }
                        >

                          ${escapeHtml(o)}

                        </option>

                      `
                    )
                    .join("")}

                </select>

              `;

            }

            else if (
              type === "textarea"
            ) {

              fieldHtml = `

                <textarea
                  name="${key}"
                  rows="4"
                >${escapeHtml(
                  record?.[key] || ""
                )}</textarea>

              `;

            }

            else {

              fieldHtml = `

                <input
                  name="${key}"
                  type="${type}"
                  value="${escapeHtml(
                    record?.[key] || ""
                  )}"
                  ${
                    key === "progress"
                      ? "min='0' max='100'"
                      : ""
                  }
                  required
                >

              `;

            }


            return `

              <div
                class="form-group ${
                  type === "textarea"
                    ? "full"
                    : ""
                }"
              >

                <label>
                  ${label}
                </label>

                ${fieldHtml}

              </div>

            `;

          }
        )
        .join("")}


      <div class="modal-actions full">

        <button
          type="button"
          class="secondary-button"
          id="cancelModal"
        >
          Cancel
        </button>

        <button
          class="primary-button"
          type="submit"
        >
          ${
            record
              ? "Save Changes"
              : "Create"
          }
        </button>

      </div>

    </form>

  `;


  $("#cancelModal").onclick =
    closeModal;


  $("#resourceForm").onsubmit =
    async (e) => {

      e.preventDefault();

      const data =
        Object.fromEntries(
          new FormData(
            e.target
          ).entries()
        );


      if (
        data.progress !== undefined
      ) {

        data.progress =
          Number(data.progress);

      }


      if (
        data.assigned_to !== undefined
      ) {

        data.assigned_to =
          data.assigned_to
            ? Number(data.assigned_to)
            : null;

      }


      if (
        data.employee_id !== undefined
      ) {

        data.employee_id =
          Number(data.employee_id);

      }


      try {

        await api(
          `/api/${resource}${
            record
              ? `/${record.id}`
              : ""
          }`,
          {

            method:
              record
                ? "PUT"
                : "POST",

            body:
              JSON.stringify(data)

          }
        );


        closeModal();

        toast(
          record
            ? "Changes saved."
            : "Record created."
        );


        await renderResource(
          resource
        );

      } catch (err) {

        toast(err.message);

      }

    };

}


// =========================
// CLOSE MODAL
// =========================

function closeModal() {

  if ($("#modalBackground")) {
    $("#modalBackground")
      .classList.remove("show");
  }

  if ($("#modal")) {
    $("#modal").innerHTML = "";
  }
}


if ($("#modalBackground")) {

  $("#modalBackground").addEventListener(
    "click",
    (e) => {

      if (
        e.target.id ===
        "modalBackground"
      ) {

        closeModal();

      }

    }
  );

}


// =========================
// LEAVES
// =========================

async function renderLeaves() {

  $("#pageContent").innerHTML = `

    <div class="page-card">

      <div class="page-header">

        <div>

          <h2>
            Leaves
          </h2>

          <p>
            Manage employee leave requests.
          </p>

        </div>

        <button
          class="primary-button"
          onclick="navigate('requests')"
        >
          Open Requests
        </button>

      </div>


      <div class="metrics-grid">

        <div class="metric">

          <span class="stat-name">
            PENDING
          </span>

          <strong>
            Requests
          </strong>

          <div class="progress">
            <span style="width:45%"></span>
          </div>

        </div>


        <div class="metric">

          <span class="stat-name">
            APPROVED
          </span>

          <strong>
            Leave
          </strong>

          <div class="progress">
            <span style="width:70%"></span>
          </div>

        </div>


        <div class="metric">

          <span class="stat-name">
            POLICY
          </span>

          <strong>
            Company
          </strong>

          <div class="progress">
            <span style="width:90%"></span>
          </div>

        </div>

      </div>


      <div class="empty">

        Leave management is connected
        to the Requests module.
        Create and approve leave
        requests there.

      </div>

    </div>

  `;
}


// =========================
// ANALYTICS
// =========================

async function renderAnalytics() {

  const data =
    await api("/api/analytics");

  const taskTotal =
    data.tasks.reduce(
      (a, b) => a + b.count,
      0
    ) || 1;

  const projectTotal =
    data.projects.reduce(
      (a, b) => a + b.count,
      0
    ) || 1;


  const completed =
    data.tasks.find(
      x => x.status === "Completed"
    )?.count || 0;

  const completionRate =
    Math.round(
      (completed / taskTotal) * 100
    );


  const activeProjects =
    data.projects.find(
      x => x.status === "Active"
    )?.count || 0;


  $("#pageContent").innerHTML = `

    <div class="page-card">

      <div class="page-header">

        <div>

          <h2>
            Analytics
          </h2>

          <p>
            Live performance data
            from the database.
          </p>

        </div>

      </div>


      <div class="metrics-grid">


        <div class="metric">

          <span class="stat-name">
            TASK COMPLETION
          </span>

          <strong>
            ${completionRate}%
          </strong>

          <div class="progress">

            <span
              style="width:${completionRate}%"
            ></span>

          </div>

        </div>


        <div class="metric">

          <span class="stat-name">
            ACTIVE PROJECTS
          </span>

          <strong>
            ${activeProjects}
          </strong>

          <div class="progress">

            <span
              style="width:${
                Math.round(
                  (activeProjects /
                    projectTotal) *
                    100
                )
              }%"
            ></span>

          </div>

        </div>


        <div class="metric">

          <span class="stat-name">
            DEPARTMENTS
          </span>

          <strong>
            ${data.employees.length}
          </strong>

          <div class="progress">

            <span
              style="width:${
                Math.min(
                  100,
                  data.employees.length *
                    15
                )
              }%"
            ></span>

          </div>

        </div>

      </div>


      <div
        class="dashboard-grid"
        style="margin-top:18px"
      >


        <div class="panel">

          <div class="panel-title">
            Tasks by status
          </div>

          ${
            data.tasks
              .map(
                x => `

                  <div class="attendance-line">

                    <span>
                      ${escapeHtml(
                        x.status
                      )}
                    </span>

                    <strong>
                      ${x.count}
                    </strong>

                  </div>

                `
              )
              .join("")
          }

        </div>


        <div class="panel">

          <div class="panel-title">
            Employees by department
          </div>

          ${
            data.employees
              .map(
                x => `

                  <div class="attendance-line">

                    <span>
                      ${escapeHtml(
                        x.department ||
                        "Other"
                      )}
                    </span>

                    <strong>
                      ${x.count}
                    </strong>

                  </div>

                `
              )
              .join("")
          }

        </div>


      </div>

    </div>

  `;
}


// =========================
// SETTINGS
// =========================

function renderSettings() {

  $("#pageContent").innerHTML = `

    <div class="page-card">

      <div class="page-header">

        <div>

          <h2>
            Settings
          </h2>

          <p>
            Manage your business system.
          </p>

        </div>

      </div>


      <div class="metrics-grid">


        <div class="metric">

          <span class="stat-name">
            ACCOUNT
          </span>

          <strong>
            ${escapeHtml(
              currentUser?.name ||
              "Administrator"
            )}
          </strong>

          <span class="stat-change green">
            Authenticated
          </span>

        </div>


        <div class="metric">

          <span class="stat-name">
            ROLE
          </span>

          <strong>
            ${escapeHtml(
              currentUser?.role ||
              "owner"
            )}
          </strong>

          <span class="stat-change green">
            Active session
          </span>

        </div>


        <div class="metric">

          <span class="stat-name">
            DATABASE
          </span>

          <strong>
            SQLite
          </strong>

          <span class="stat-change green">
            Connected
          </span>

        </div>


      </div>


      <div class="empty">

        For production deployment,
        change the default admin password
        and JWT secret on the server.

      </div>

    </div>

  `;
}


// =========================
// START
// =========================

boot();