import apiClient from './apiClient';

export const reminderService = {
  async getVapidKey() {
    const response = await apiClient.get('/reminders/vapid-key');
    return response.data;
  },

  async subscribe(subscription) {
    // Explicitly call .toJSON() if subscription is a PushSubscription object
    const payload = (subscription && typeof subscription.toJSON === 'function')
      ? subscription.toJSON()
      : subscription;
    const response = await apiClient.post('/reminders/subscribe', payload);
    return response.data;
  },

  async unsubscribe(endpoint) {
    const response = await apiClient.post('/reminders/unsubscribe', { endpoint });
    return response.data;
  },

  async sendTestNotification() {
    const response = await apiClient.post('/reminders/test');
    return response.data;
  },

  async triggerDueReminders() {
    const response = await apiClient.post('/reminders/trigger');
    return response.data;
  },

  async getSubscribersCount() {
    const response = await apiClient.get('/reminders/subscribers');
    return response.data;
  },

  async addReminder(text, dueTime = null, imageFile = null) {
    const formData = new FormData();
    formData.append('text', text);
    if (dueTime) formData.append('due_time', dueTime);
    if (imageFile) formData.append('image', imageFile, 'reminder.jpg');

    const response = await apiClient.post('/reminders/add', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  }
};

export default reminderService;
