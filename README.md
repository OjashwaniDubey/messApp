# Messmate

A small, responsive campus dining feedback prototype. Students can rate a meal, flag issues, and leave an optional comment. The overview shows feedback insights and a committee update feed.

## Run locally

Open `index.html` in a browser, or serve the project directory with any static web server, for example:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Prototype notes

- No build step or third-party JavaScript dependencies.
- Feedback and committee updates are stored in the browser's local storage; they are not sent to a server or shared across devices.
- The dashboard starts with sample data so the insights have content on first launch. A submitted rating updates the summary metrics.
- The sample dashboard dates and seeded ratings are illustrative.
