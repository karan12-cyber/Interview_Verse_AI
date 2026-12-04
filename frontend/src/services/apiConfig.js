export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  globalThis.__TEST_API_URL__ ||
  '/api'
).replace(/\/$/, '');
