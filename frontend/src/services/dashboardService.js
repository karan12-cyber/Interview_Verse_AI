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
    return apiRequest('/dashboard/profile');
  },
  updateProfile(profile) {
    return apiRequest('/dashboard/profile', { method: 'PUT', body: profile });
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
