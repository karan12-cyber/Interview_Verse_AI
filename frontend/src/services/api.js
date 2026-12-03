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

  const contentType = response.headers.get('content-type') || '';
  const responseText = await response.text();
  let payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const error = payload?.error || {};
    const fallbackMessage = contentType.includes('application/json')
      ? `The request failed with HTTP ${response.status}.`
      : response.status >= 500
        ? 'The backend API could not be reached. Start the Node API and private Resume Analyzer service, then retry.'
        : `The API returned an unreadable response (HTTP ${response.status}). Check the API URL and route.`;
    throw new ApiError(
      error.message || payload?.message || payload?.detail || fallbackMessage,
      response.status,
      error.code || payload?.code,
      error.details,
    );
  }
  if (!payload || typeof payload !== 'object') {
    throw new ApiError(
      'The API returned an invalid response. Check that VITE_API_URL points to the backend API.',
      response.status,
      'INVALID_API_RESPONSE',
    );
  }
  return payload;
}
