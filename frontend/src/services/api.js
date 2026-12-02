import { API_BASE_URL } from './apiConfig';
import { authService } from './authService';

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = authService.getToken();
  if (token) headers.set('Authorization', 'Bearer ' + token);

  let body = options.body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(API_BASE_URL + path, { ...options, headers, body });
  } catch {
    throw new ApiError('The API could not be reached. Check the server connection and try again.', 0, 'NETWORK_ERROR');
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error || {};
    throw new ApiError(error.message || payload?.message || 'The request could not be completed.', response.status, error.code, error.details);
  }
  return payload;
}
