import { apiRequest } from './api';

export const publicService = {
  getStats() {
    return apiRequest('/public/stats');
  },
  submitContact(contact) {
    return apiRequest('/contact', { method: 'POST', body: contact });
  },
  subscribeToNewsletter(email) {
    return apiRequest('/newsletter/subscribe', { method: 'POST', body: { email } });
  },
};
