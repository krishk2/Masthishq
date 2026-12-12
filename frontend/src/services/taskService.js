import apiClient from './apiClient';

export const taskService = {
  async getTasks(patientId) {
    const url = patientId ? `/caregiver/tasks?patient_id=${encodeURIComponent(patientId)}` : '/caregiver/tasks';
    const response = await apiClient.get(url);
    return response.data;
  },

  async generateTasks(patientId = 'test_patient', numMessages = 20) {
    const response = await apiClient.post(
      `/caregiver/tasks/generate?patient_id=${encodeURIComponent(patientId)}&num_messages=${numMessages}`
    );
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
