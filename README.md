# Messmate

A small, responsive campus dining feedback prototype. Students can rate a meal, flag issues, and leave an optional comment. The overview shows feedback insights and a committee update feed.

## Run locally

Requires Node.js 22.13 or newer. Install no packages; SQLite is provided by Node.

```sh
npm start
```

Then visit `http://localhost:3000`. Set `PORT` to use a different port.

## Backend

- `GET /api/health` checks that the server is running.
- `GET` and `POST /api/feedback` read and submit anonymous meal feedback.
- `GET` and `POST /api/changes` read and post committee updates.
- Data is stored in `data/messmate.sqlite`, created automatically on first startup and excluded from Git. The database starts with illustrative sample feedback.
- Feedback is not associated with a name, student ID, or account. Committee updates are currently unauthenticated, so restrict access before deploying publicly.

Run the API tests with `npm test`.
