// Runs before the first paint, so the app doesn't flash in the default theme.
// The security policy doesn't allow this inside index.html. See src/client/theme.ts.
try {
  const theme = localStorage.getItem('vocablearning.theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch {
  // Storage is blocked: start with the default theme.
}
