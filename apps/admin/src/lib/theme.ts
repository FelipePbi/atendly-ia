const KEY = "avenly-admin:theme";

/** Sem escolha guardada, segue o aparelho. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");document.documentElement.dataset.theme=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`;

export function toggleTheme(): void {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // Sem armazenamento, a escolha vale até fechar a aba.
  }
}
