import { createReadStream, mkdirSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = fileURLToPath(new URL(".", import.meta.url));
const allowedMeals = new Set(["Breakfast", "Lunch", "Dinner"]);
const allowedIssues = new Set([
  "Could be warmer",
  "More variety",
  "Too spicy",
  "Portion size",
  "Taste",
  "All good",
]);
const sampleFeedback = [
  { meal: "Lunch", rating: 4, issues: ["Could be warmer"], date: "2026-10-14" },
  { meal: "Lunch", rating: 5, issues: [], date: "2026-10-14" },
  { meal: "Dinner", rating: 4, issues: ["More variety"], date: "2026-10-15" },
  { meal: "Breakfast", rating: 3, issues: ["Could be warmer", "More variety"], date: "2026-10-15" },
  { meal: "Lunch", rating: 5, issues: [], date: "2026-10-15" },
  { meal: "Dinner", rating: 4, issues: ["Too spicy"], date: "2026-10-16" },
  { meal: "Breakfast", rating: 4, issues: ["Could be warmer"], date: "2026-10-16" },
  { meal: "Lunch", rating: 5, issues: [], date: "2026-10-16" },
];
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};
const publicFiles = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/app.js", "app.js"],
  ["/styles.css", "styles.css"],
]);

function initializeDatabase(databasePath) {
  mkdirSync(resolve(databasePath, ".."), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY,
      meal TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      issues TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS changes (
      id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL
    );
  `);

  const feedbackCount = database.prepare("SELECT COUNT(*) AS count FROM feedback").get().count;
  if (feedbackCount === 0) {
    const insert = database.prepare(
      "INSERT INTO feedback (meal, rating, issues, date) VALUES (?, ?, ?, ?)",
    );
    for (const entry of sampleFeedback) {
      insert.run(entry.meal, entry.rating, JSON.stringify(entry.issues), entry.date);
    }
  }

  return database;
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16_384) {
      const error = new Error("Request body is too large.");
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

function validateFeedback(value) {
  return value
    && allowedMeals.has(value.meal)
    && Number.isInteger(value.rating)
    && value.rating >= 1
    && value.rating <= 5
    && Array.isArray(value.issues)
    && value.issues.length <= allowedIssues.size
    && value.issues.every((issue) => allowedIssues.has(issue))
    && new Set(value.issues).size === value.issues.length
    && typeof value.comment === "string"
    && value.comment.length <= 240;
}

function validateChange(value) {
  return value
    && typeof value.title === "string"
    && value.title.trim().length > 0
    && value.title.trim().length <= 72
    && typeof value.detail === "string"
    && value.detail.length <= 140;
}

function formatChangeDate(date) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })
    .format(date)
    .toUpperCase();
}

function serveStatic(pathname, method, response) {
  const fileName = publicFiles.get(pathname);
  if (!fileName) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const filePath = join(root, fileName);
  response.writeHead(200, {
    "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
  });
  if (method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(filePath).pipe(response);
}

export function createAppServer({ databasePath = join(root, "data", "messmate.sqlite") } = {}) {
  const database = initializeDatabase(databasePath);
  const server = createHttpServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (request.method === "GET" && url.pathname === "/api/health") {
        sendJson(response, 200, { status: "ok" });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/feedback") {
        const rows = database.prepare(
          "SELECT meal, rating, issues, comment, date FROM feedback ORDER BY id",
        ).all();
        sendJson(response, 200, rows.map((row) => ({ ...row, issues: JSON.parse(row.issues) })));
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/feedback") {
        const value = await readJson(request);
        if (!validateFeedback(value)) {
          sendJson(response, 400, { error: "Provide a meal, a 1–5 rating, valid issues, and a comment of at most 240 characters." });
          return;
        }
        const entry = {
          meal: value.meal,
          rating: value.rating,
          issues: value.issues,
          comment: value.comment.trim(),
          date: new Date().toISOString().slice(0, 10),
        };
        database.prepare(
          "INSERT INTO feedback (meal, rating, issues, comment, date) VALUES (?, ?, ?, ?, ?)",
        ).run(entry.meal, entry.rating, JSON.stringify(entry.issues), entry.comment, entry.date);
        sendJson(response, 201, entry);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/changes") {
        const rows = database.prepare(
          "SELECT title, detail, date FROM changes ORDER BY id",
        ).all();
        sendJson(response, 200, rows);
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/changes") {
        const value = await readJson(request);
        if (!validateChange(value)) {
          sendJson(response, 400, { error: "Provide a title of 1–72 characters and detail of at most 140 characters." });
          return;
        }
        const entry = {
          title: value.title.trim(),
          detail: value.detail.trim(),
          date: formatChangeDate(new Date()),
        };
        database.prepare(
          "INSERT INTO changes (title, detail, date) VALUES (?, ?, ?)",
        ).run(entry.title, entry.detail, entry.date);
        sendJson(response, 201, entry);
        return;
      }

      if (url.pathname.startsWith("/api/")) {
        sendJson(response, 404, { error: "API endpoint not found." });
        return;
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" });
        response.end();
        return;
      }
      serveStatic(url.pathname, request.method, response);
    } catch (error) {
      if (error.status) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("Request failed:", error);
      sendJson(response, 500, { error: "An unexpected server error occurred." });
    }
  });

  server.on("close", () => database.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const server = createAppServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`Messmate is listening on http://localhost:${port}`);
  });
}
