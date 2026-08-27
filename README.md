# ZENVOARA Business OS

## Run
1. Install Node.js 18+.
2. Open this folder in a terminal.
3. Run:
   npm install
   npm start
4. Open http://localhost:3000

## Demo login
Email: admin@zenvoara.com
Password: admin123

The backend creates `zenvoara.db` automatically and persists employees, tasks, projects, meetings, attendance, requests, problems and ideas.

For a real deployment, set:
- JWT_SECRET
- a strong admin password
- HTTPS
- a production database if needed
