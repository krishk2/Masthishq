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
    return reminderService.createReminder({ text, dueTime, imageFile });
  },

  // ---- Caregiver reminder management (scoped to the signed-in care circle) ----

  /** List reminders. status: 'pending' | 'notified' | 'cancelled' | 'all' (server default hides cancelled). */
  async listReminders(status) {
    const response = await apiClient.get('/reminders', {
      params: status ? { status } : undefined,
    });
    return response.data?.reminders || [];
  },

  /** Create a reminder. dueTime is an ISO-8601 string with offset; repeat is 'none' | 'daily'. */
  async createReminder({ text, dueTime = null, repeat = 'none', imageFile = null }) {
    const formData = new FormData();
    formData.append('text', text);
    if (dueTime) formData.append('due_time', dueTime);
    formData.append('repeat', repeat || 'none');
    formData.append('timezone', currentTimezone());
    if (imageFile) formData.append('image', imageFile, imageFileName(imageFile));

    const response = await apiClient.post('/reminders/add', formData);
    return response.data;
  },

  /** Change a reminder. Only the fields given are sent; removeImage drops the current photo. */
  async updateReminder(id, { text, dueTime, repeat, imageFile, removeImage = false } = {}) {
    const formData = new FormData();
    if (text !== undefined) formData.append('text', text);
    // The timezone goes only with a new time picked here. On its own, a timezone moves the
    // reminder to the same clock time in that zone, so editing just the text or photo from
    // another country must not send it.
    if (dueTime) {
      formData.append('due_time', dueTime);
      formData.append('timezone', currentTimezone());
    }
    if (repeat) formData.append('repeat', repeat);
    if (imageFile) {
      formData.append('image', imageFile, imageFileName(imageFile));
    } else if (removeImage) {
      formData.append('remove_image', 'true');
    }

    const response = await apiClient.patch(`/reminders/${encodeURIComponent(id)}`, formData);
    return response.data;
  },

  /** Cancel a reminder so it is not sent. */
  async cancelReminder(id) {
    const response = await apiClient.delete(`/reminders/${encodeURIComponent(id)}`);
    return response.data;
  },

  /** Reminder photos come back as server paths like /static/uploads/...; turn them into a usable URL. */
  resolveImageUrl(path) {
    if (!path) return null;
    if (/^(https?:|data:|blob:)/i.test(path)) return path;
    try {
      const base = new URL(apiClient.defaults.baseURL || '/', window.location.origin);
      return new URL(path, base).toString();
    } catch {
      return path;
    }
  },
};

function currentTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// The server checks the file extension, so give the upload a name that matches its type.
const EXTENSION_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function imageFileName(file) {
  const name = typeof file?.name === 'string' ? file.name : '';
  if (/\.(jpe?g|png|webp|gif)$/i.test(name)) return name;
  return `reminder.${EXTENSION_BY_TYPE[file?.type] || 'jpg'}`;
}

export default reminderService;
