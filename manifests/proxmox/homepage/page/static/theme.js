/* Loaded before the page is drawn, so a chosen mode never flashes the other one. Without a choice the system decides. */
const theme = { get: () => { try { return localStorage.theme || 'auto' } catch { return 'auto' } }, set(v) { try { localStorage.theme = v } catch {} document.documentElement.dataset.theme = v } };
theme.set(theme.get());
