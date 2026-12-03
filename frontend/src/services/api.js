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

async function sendRequest(path, options, token) {
  const { responseType, ...fetchOptions } = options;
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', 'Bearer ' + token);

  let body = options.body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  try {
    return await fetch(API_BASE_URL + path, {
      ...fetchOptions,
      credentials: 'include',
      headers,
      body,
    });
  } catch {
    throw new ApiError('The API could not be reached. Check the server connection and try again.', 0, 'NETWORK_ERROR');
  }
}

async function parseResponse(response, responseType) {
  const contentType = response.headers.get('content-type') || '';
  if (responseType === 'blob' && response.ok) {
    return { data: await response.blob(), headers: response.headers };
  }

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

export async function apiRequest(path, options = {}) {
  const token = authService.getToken();
  let response = await sendRequest(path, options, token);

  if (response.status === 401 && token) {
    let refreshed;
    try {
      refreshed = await authService.refreshAccessToken();
    } catch (refreshError) {
      if (refreshError.status === 401 || refreshError.status === 403) {
        authService.clearSession();
        throw new ApiError('Your session has expired. Please sign in again.', 401, 'UNAUTHENTICATED');
      }
      throw new ApiError(
        refreshError.message || 'Your session could not be refreshed. Please try again.',
        refreshError.status || 0,
        refreshError.code || 'SESSION_REFRESH_FAILED'
      );
    }
    response = await sendRequest(path, options, refreshed.token);
    if (response.status === 401) authService.clearSession();
  }

  return parseResponse(response, options.responseType);
}
