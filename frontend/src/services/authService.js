/**
 * InterviewVerse AI — Client Authentication Service
 * Handles API communication, token storage, and session persistence.
 */


import { API_BASE_URL } from './apiConfig.js';

const TOKEN_KEY = 'iv_auth_token';
const USER_KEY = 'iv_auth_user';
const REMEMBER_KEY = 'iv_remember_me';
const PENDING_EMAIL_KEY = 'pending_reg_email';

const API_URL = API_BASE_URL;
const DEFAULT_TIMEOUT_MS = 15000;
const EMAIL_ACTION_TIMEOUT_MS = 45000;

async function request(path, options = {}) {
  const { headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, ...rest } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_URL}${path}`, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      signal: controller.signal,
      ...rest,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(data.message || `Request failed (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('The authentication request timed out. Check the Node API and its MongoDB or email connection, then retry.');
    }
    if (err.status !== undefined) {
      throw err;
    }
    throw new Error('Unable to reach the authentication server. Please ensure the backend is running.');
  } finally {
    clearTimeout(timeoutId);
  }
}

export const authService = {
  getApiUrl() {
    return API_URL;
  },

  getGoogleAuthUrl() {
    return `${API_URL}/auth/google`;
  },

  async login(email, password, rememberMe = false) {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
    });
    this.setSession(data.token, data.user, rememberMe);
    return { success: true, token: data.token, user: data.user };
  },

  async register(name, email, targetRole, password, confirmPassword, agreeTerms = true) {
    const data = await request('/auth/register', {
      method: 'POST',
      timeoutMs: EMAIL_ACTION_TIMEOUT_MS,
      body: JSON.stringify({
        name,
        email,
        targetRole,
        password,
        confirmPassword,
        agreeTerms,
      }),
    });

    sessionStorage.setItem(PENDING_EMAIL_KEY, data.email || email);
    return {
      success: true,
      requireOtp: data.requireOtp ?? true,
      email: data.email || email,
      message: data.message,
      developmentOtp: data.developmentOtp,
    };
  },

  async verifyOtp(email, otp) {
    const data = await request('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    });

    if (data.token && data.user) {
      this.setSession(data.token, data.user, true);
    }
    sessionStorage.removeItem(PENDING_EMAIL_KEY);
    return {
      success: true,
      token: data.token,
      user: data.user,
      message: data.message || 'Account verified successfully!',
    };
  },

  async resendOtp(email) {
    const data = await request('/auth/resend-otp', {
      method: 'POST',
      timeoutMs: EMAIL_ACTION_TIMEOUT_MS,
      body: JSON.stringify({ email }),
    });
    return {
      success: true,
      message: data.message || 'A new 6-digit verification code has been sent.',
      developmentOtp: data.developmentOtp,
    };
  },

  async forgotPassword(email) {
    const data = await request('/auth/forgot-password', {
      method: 'POST',
      timeoutMs: EMAIL_ACTION_TIMEOUT_MS,
      body: JSON.stringify({ email }),
    });
    return {
      success: true,
      message: data.message,
    };
  },

  async resetPassword(token, password, confirmPassword) {
    const data = await request(`/auth/reset-password/${encodeURIComponent(token)}`, {
      method: 'POST',
      body: JSON.stringify({ password, confirmPassword }),
    });
    return {
      success: true,
      message: data.message,
    };
  },

  async getMe(token = this.getToken()) {
    if (!token) {
      throw new Error('No access token available.');
    }
    const data = await request('/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    return data.user;
  },

  async refreshAccessToken() {
    const data = await request('/auth/refresh', {
      method: 'POST',
    });
    const rememberMe = this.isRememberMe();
    this.setSession(data.token, data.user, rememberMe);
    return { token: data.token, user: data.user };
  },

  async completeOAuthLogin(token) {
    const user = await this.getMe(token);
    this.setSession(token, user, true);
    return { token, user };
  },

  async logout() {
    try {
      await request('/auth/logout', {
        method: 'POST',
      });
    } catch {
      // Clear local session even if backend is temporarily unreachable
    } finally {
      this.clearSession();
    }
  },

  setSession(token, user, rememberMe = false) {
    this.clearSession();
    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem(TOKEN_KEY, token);
    storage.setItem(USER_KEY, JSON.stringify(user));
    storage.setItem(REMEMBER_KEY, rememberMe ? 'true' : 'false');
  },

  clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(REMEMBER_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(REMEMBER_KEY);
  },

  getToken() {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || null;
  },

  isRememberMe() {
    return (localStorage.getItem(REMEMBER_KEY) || sessionStorage.getItem(REMEMBER_KEY)) === 'true';
  },

  getCurrentUser() {
    try {
      const userStr = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  },

  isAuthenticated() {
    return Boolean(this.getToken());
  },
};
