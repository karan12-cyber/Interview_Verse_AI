import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { authService } from '../services/authService.js';

export const initializeAuth = createAsyncThunk('auth/initialize', async () => {
  const token = authService.getToken();

  if (token) {
    try {
      const user = await authService.getMe(token);
      authService.setSession(token, user, authService.isRememberMe());
      return { token, user };
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        try {
          return await authService.refreshAccessToken();
        } catch {
          authService.clearSession();
          return { token: null, user: null };
        }
      }
      // Keep stored session if backend is temporarily unreachable
      return { token, user: authService.getCurrentUser() };
    }
  }

  try {
    return await authService.refreshAccessToken();
  } catch {
    return { token: null, user: null };
  }
});

export const loginUser = createAsyncThunk(
  'auth/login',
  async ({ email, password, rememberMe }, { rejectWithValue }) => {
    try {
      return await authService.login(email, password, rememberMe);
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'Unable to sign in.',
        requireOtp: Boolean(err.data?.requireOtp),
        email: err.data?.email || email,
      });
    }
  }
);

export const verifyOtpUser = createAsyncThunk(
  'auth/verifyOtp',
  async ({ email, otp }, { rejectWithValue }) => {
    try {
      return await authService.verifyOtp(email, otp);
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'Invalid or expired verification code.',
      });
    }
  }
);

export const completeGoogleOAuth = createAsyncThunk(
  'auth/googleOAuth',
  async (token, { rejectWithValue }) => {
    try {
      return await authService.completeOAuthLogin(token);
    } catch (err) {
      authService.clearSession();
      return rejectWithValue({
        message: err.message || 'Google authentication failed.',
      });
    }
  }
);

export const logoutUser = createAsyncThunk('auth/logout', async () => {
  await authService.logout();
  return null;
});

const initialToken = authService.getToken();
const initialUser = authService.getCurrentUser();

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    user: initialUser,
    token: initialToken,
    isAuthenticated: Boolean(initialToken),
    isInitialized: false,
    isLoading: false,
    error: null,
  },
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
    sessionExpired(state) {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = 'Your session has expired. Please sign in again.';
    },
    profileUpdated(state, action) {
      state.user = { ...state.user, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(initializeAuth.pending, (state) => {
        state.isInitialized = false;
      })
      .addCase(initializeAuth.fulfilled, (state, action) => {
        state.token = action.payload?.token || null;
        state.user = action.payload?.user || null;
        state.isAuthenticated = Boolean(action.payload?.token && action.payload?.user);
        state.isInitialized = true;
      })
      .addCase(initializeAuth.rejected, (state) => {
        state.token = null;
        state.user = null;
        state.isAuthenticated = false;
        state.isInitialized = true;
      })
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.isInitialized = true;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message || 'Unable to sign in.';
      })
      .addCase(verifyOtpUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(verifyOtpUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.token = action.payload.token || null;
        state.user = action.payload.user || null;
        state.isAuthenticated = Boolean(action.payload.token && action.payload.user);
        state.isInitialized = true;
      })
      .addCase(verifyOtpUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload?.message || 'OTP verification failed.';
      })
      .addCase(completeGoogleOAuth.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(completeGoogleOAuth.fulfilled, (state, action) => {
        state.isLoading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.isInitialized = true;
      })
      .addCase(completeGoogleOAuth.rejected, (state, action) => {
        state.isLoading = false;
        state.token = null;
        state.user = null;
        state.isAuthenticated = false;
        state.error = action.payload?.message || 'Google authentication failed.';
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.token = null;
        state.user = null;
        state.isAuthenticated = false;
        state.isLoading = false;
        state.error = null;
      })
      .addCase(logoutUser.rejected, (state) => {
        state.token = null;
        state.user = null;
        state.isAuthenticated = false;
        state.isLoading = false;
        state.error = null;
      });
  },
});

export const { clearAuthError, profileUpdated, sessionExpired } = authSlice.actions;
export default authSlice.reducer;
