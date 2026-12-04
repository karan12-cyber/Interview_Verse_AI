const viteEnvironment = import.meta.env || {};

export const API_BASE_URL = (
  viteEnvironment.VITE_API_URL ||
  globalThis.__TEST_API_URL__ ||
  '/api'
).replace(/\/$/, '');
