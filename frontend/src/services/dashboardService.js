import { apiRequest } from './api';

function queryString(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  const value = query.toString();
  return value ? '?' + value : '';
}

export const dashboardService = {
  getOverview() {
    return apiRequest('/dashboard/overview');
  },
  getProfile() {
    return apiRequest('/auth/me').then((response) => ({
      ...response,
      data: response.user,
    }));
  },
  updateProfile(profile) {
    return apiRequest('/auth/me/profile', { method: 'PUT', body: profile }).then((response) => ({
      ...response,
      data: response.user,
    }));
  },
  uploadProfileAvatar(file) {
    const body = new FormData();
    body.append('avatar', file);
    return apiRequest('/auth/me/avatar', { method: 'POST', body }).then((response) => ({
      ...response,
      data: response.user,
    }));
  },
  removeProfileAvatar() {
    return apiRequest('/auth/me/avatar', { method: 'DELETE' }).then((response) => ({
      ...response,
      data: response.user,
    }));
  },
  getInterviews(params) {
    return apiRequest('/dashboard/interviews' + queryString(params));
  },
  getResumes(params) {
    return apiRequest('/dashboard/resumes' + queryString(params));
  },
  saveResumeAnalysis(record) {
    return apiRequest('/dashboard/resumes', { method: 'POST', body: record });
  },
  getAnalytics() {
    return apiRequest('/dashboard/analytics');
  },
  getActivity(params) {
    return apiRequest('/dashboard/activity' + queryString(params));
  },
};
