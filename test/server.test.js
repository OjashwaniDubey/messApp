import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createAppServer } from "../server.js";

let directory;
let server;
let baseUrl;
let databasePath;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "messmate-test-"));
  databasePath = join(directory, "test.sqlite");
  server = createAppServer({ databasePath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await rm(directory, { recursive: true, force: true });
});

test("serves the app and reports API health", async () => {
  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Messmate/);

  const privateFile = await fetch(`${baseUrl}/server.js`);
  assert.equal(privateFile.status, 404);

  const health = await fetch(`${baseUrl}/api/health`);
  assert.deepEqual(await health.json(), { status: "ok" });
});

test("seeds sample feedback and persists valid anonymous submissions", async () => {
  const initial = await fetch(`${baseUrl}/api/feedback`).then((response) => response.json());
  assert.equal(initial.length, 8);

  const submission = {
    meal: "Lunch",
    rating: 5,
    issues: ["Taste"],
    comment: "Fresh and delicious",
  };
  const created = await fetch(`${baseUrl}/api/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submission),
  });
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), { ...submission, date: new Date().toISOString().slice(0, 10) });

  const saved = await fetch(`${baseUrl}/api/feedback`).then((response) => response.json());
  assert.equal(saved.length, 9);
  assert.equal(saved.at(-1).comment, submission.comment);
});

test("rejects invalid feedback and persists committee updates", async () => {
  const invalid = await fetch(`${baseUrl}/api/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meal: "Lunch", rating: 9, issues: [], comment: "" }),
  });
  assert.equal(invalid.status, 400);

  const created = await fetch(`${baseUrl}/api/changes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Warmer lunches", detail: "Serving trays were adjusted." }),
  });
  assert.equal(created.status, 201);
  const [change] = await fetch(`${baseUrl}/api/changes`).then((response) => response.json());
  assert.deepEqual(change, await created.json());
});

test("keeps feedback and committee updates after a server restart", async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  server = createAppServer({ databasePath });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const feedback = await fetch(`${baseUrl}/api/feedback`).then((response) => response.json());
  const changes = await fetch(`${baseUrl}/api/changes`).then((response) => response.json());
  assert.equal(feedback.length, 9);
  assert.equal(changes.length, 1);
});
