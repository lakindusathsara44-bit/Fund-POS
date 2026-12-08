const themeButton = document.querySelector("#theme-toggle");
const root = document.documentElement;
const savedTheme = localStorage.getItem("fund-pos-theme");
const preferredTheme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
let theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : "dark";

function applyTheme(nextTheme) {
  theme = nextTheme;
  root.dataset.theme = theme;
  themeButton.textContent = theme === "dark" ? "Light mode" : "Dark mode";
  themeButton.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  localStorage.setItem("fund-pos-theme", theme);
}

applyTheme(savedTheme ? theme : "dark");
themeButton.addEventListener("click", () => applyTheme(theme === "dark" ? "light" : "dark"));
