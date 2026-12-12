import apiClient from './apiClient';

export const taskService = {
  async getTasks(patientId) {
    const url = patientId ? `/caregiver/tasks?patient_id=${encodeURIComponent(patientId)}` : '/caregiver/tasks';
    const response = await apiClient.get(url);
    return response.data;
  },

  // Suggests tasks from recent conversations in the caregiver's care circle.
  async generateTasks(patientId = null, numMessages = 20) {
    const params = new URLSearchParams({ num_messages: String(numMessages) });
    if (patientId) params.set('patient_id', patientId);
    const response = await apiClient.post(`/caregiver/tasks/generate?${params}`);
    return response.data;
  },

  async updateTaskStatus(taskId, status) {
    const response = await apiClient.patch(
      `/caregiver/tasks/${taskId}?status=${encodeURIComponent(status)}`
    );
    return response.data;
  },

  async deleteTask(taskId) {
    const response = await apiClient.delete(`/caregiver/tasks/${taskId}`);
    return response.data;
  }
};

export default taskService;
