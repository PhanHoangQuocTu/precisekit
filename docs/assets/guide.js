// Lightweight interactive enhancements for static SEO guide pages: theme toggle + clipboard copy.
const root = document.documentElement;
const themeBtn = document.getElementById("theme");
const resetTimers = new WeakMap();

const effectiveTheme = () => {
  const explicit = root.dataset.theme;
  if (explicit === "light" || explicit === "dark") return explicit;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

themeBtn?.addEventListener("click", () => {
  const next = effectiveTheme() === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("fdc-theme", next); } catch { /* ignore storage restrictions */ }
});

const scheduleReset = (button, label, done) => {
  const previous = resetTimers.get(button);
  if (previous !== undefined) clearTimeout(previous);
  button.textContent = label;
  button.classList.toggle("is-done", done);
  resetTimers.set(
    button,
    setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("is-done");
      resetTimers.delete(button);
    }, 1500),
  );
};

for (const button of document.querySelectorAll(".code > .copy")) {
  button.addEventListener("click", async () => {
    const code = button.closest(".code")?.querySelector("code")?.textContent ?? "";
    if (!code) return;
    if (typeof navigator.clipboard?.writeText !== "function") {
      scheduleReset(button, "Unavailable", false);
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      scheduleReset(button, "Copied", true);
    } catch {
      scheduleReset(button, "Failed", false);
    }
  });
}
