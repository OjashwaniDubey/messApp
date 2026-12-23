const ratingLabels = ["", "Needs work", "Could be better", "It was okay", "Really good", "Loved it"];
const feedbackForm = document.querySelector("#feedback-form");
const toast = document.querySelector("#toast");
let toastTimer;
let feedback = [];
let changes = [];

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "The server could not complete your request.");
  return data;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

function showPage(pageName) {
  const overview = pageName === "overview";
  document.querySelector("#overview-page").hidden = !overview;
  document.querySelector("#feedback-page").hidden = overview;
  document.querySelector("#breadcrumb-current").textContent = overview ? "Overview" : "Give feedback";
  document.querySelectorAll(".nav-item").forEach((item) => {
    const active = item.dataset.page === pageName;
    item.classList.toggle("is-active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-page]").forEach((button) => {
  button.addEventListener("click", () => showPage(button.dataset.page));
});
document.querySelectorAll("[data-go-feedback]").forEach((button) => {
  button.addEventListener("click", () => showPage("feedback"));
});
document.querySelectorAll("[data-go-overview]").forEach((button) => {
  button.addEventListener("click", () => showPage("overview"));
});

document.querySelectorAll(".star-button").forEach((button) => {
  button.addEventListener("click", () => {
    const rating = Number(button.dataset.rating);
    document.querySelector("#rating-value").value = String(rating);
    document.querySelectorAll(".star-button").forEach((star) => {
      const selected = Number(star.dataset.rating) <= rating;
      star.classList.toggle("is-selected", selected);
      star.setAttribute("aria-pressed", String(Number(star.dataset.rating) === rating));
    });
    document.querySelector("#rating-label").textContent = ratingLabels[rating];
  });
});

document.querySelector("#comment").addEventListener("input", (event) => {
  document.querySelector("#char-count").textContent = String(event.target.value.length);
});

feedbackForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!feedbackForm.reportValidity()) return;
  const formData = new FormData(feedbackForm);
  const entry = {
    meal: formData.get("meal"),
    rating: Number(formData.get("rating")),
    issues: formData.getAll("issues"),
    comment: String(formData.get("comment") || "").trim(),
  };
  const submitButton = feedbackForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    feedback.push(await apiRequest("/api/feedback", {
      method: "POST",
      body: JSON.stringify(entry),
    }));
    feedbackForm.reset();
    document.querySelectorAll(".star-button").forEach((star) => {
      star.classList.remove("is-selected");
      star.removeAttribute("aria-pressed");
    });
    document.querySelector("#rating-value").value = "";
    document.querySelector("#rating-label").textContent = "Tap a star";
    document.querySelector("#char-count").textContent = "0";
    showToast("Thanks! Your anonymous feedback helps make meals better.");
    showPage("overview");
    renderInsights();
  } catch (error) {
    showToast(error.message);
  } finally {
    submitButton.disabled = false;
  }
});

const issueMap = {
  "Could be warmer": "#issue-warm-count",
  "More variety": "#issue-variety-count",
  "Too spicy": "#issue-spice-count",
};

function renderInsights() {
  const count = feedback.length;
  if (!count) return;
  const average = feedback.reduce((sum, entry) => sum + Number(entry.rating || 0), 0) / count;
  document.querySelector("#average-rating").textContent = average.toFixed(1);
  document.querySelector("#chart-average").textContent = average.toFixed(1);
  document.querySelector("#response-count").textContent = count.toLocaleString();
  document.querySelector("#issue-response-count").textContent = `${feedback.filter((entry) => entry.issues.length > 0).length} responses`;

  Object.entries(issueMap).forEach(([issue, selector]) => {
    const total = feedback.reduce((sum, entry) => sum + Number(entry.issues.includes(issue)), 0);
    document.querySelector(selector).textContent = String(total);
  });

  const mealRatings = new Map();
  feedback.forEach((entry) => {
    const current = mealRatings.get(entry.meal) || { total: 0, count: 0 };
    current.total += Number(entry.rating || 0);
    current.count += 1;
    mealRatings.set(entry.meal, current);
  });
  const sortedMeals = [...mealRatings.entries()]
    .map(([meal, values]) => ({ meal, average: values.total / values.count }))
    .sort((a, b) => b.average - a.average);
  if (sortedMeals.length) {
    document.querySelector("#top-meal").textContent = sortedMeals[0].meal;
    document.querySelector("#top-meal-rating").textContent = sortedMeals[0].average.toFixed(1);
    document.querySelector("#needs-love").textContent = sortedMeals.at(-1).meal;
    document.querySelector("#needs-love-rating").textContent = sortedMeals.at(-1).average.toFixed(1);
  }
}

function renderChanges() {
  const list = document.querySelector("#change-list");
  changes.forEach((change) => {
    const article = document.createElement("article");
    article.className = "change-item";
    const line = document.createElement("span");
    line.className = "change-line";
    const date = document.createElement("div");
    date.className = "change-date";
    date.textContent = `${change.date} · COMMITTEE UPDATE`;
    const title = document.createElement("strong");
    title.textContent = change.title;
    const detail = document.createElement("p");
    detail.textContent = change.detail || "The committee shared a dining update.";
    article.append(line, date, title, detail);
    list.prepend(article);
  });
}

const changeForm = document.querySelector("#change-form");
document.querySelector("#open-change-form").addEventListener("click", () => {
  changeForm.hidden = !changeForm.hidden;
  if (!changeForm.hidden) document.querySelector("#change-title").focus();
});
document.querySelector("#cancel-change").addEventListener("click", () => {
  changeForm.reset();
  changeForm.hidden = true;
});
changeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = document.querySelector("#change-title").value.trim();
  const detail = document.querySelector("#change-detail").value.trim();
  if (!title) return;
  const submitButton = changeForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    changes.push(await apiRequest("/api/changes", {
      method: "POST",
      body: JSON.stringify({ title, detail }),
    }));
    renderChanges();
    changeForm.reset();
    changeForm.hidden = true;
    showToast("Update posted to the committee feed.");
  } catch (error) {
    showToast(error.message);
  } finally {
    submitButton.disabled = false;
  }
});

async function initialize() {
  try {
    [feedback, changes] = await Promise.all([
      apiRequest("/api/feedback"),
      apiRequest("/api/changes"),
    ]);
    renderInsights();
    renderChanges();
  } catch (error) {
    console.error("Unable to load Messmate data:", error);
    showToast("Couldn't connect to the backend. Start the server and reload.");
  }
}

initialize();
