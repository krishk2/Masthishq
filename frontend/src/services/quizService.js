import apiClient from './apiClient';

export const quizService = {
  async getDailyQuiz() {
    const response = await apiClient.get('/quiz/daily');
    return response.data;
  },

  async submitQuiz(submission) {
    const response = await apiClient.post('/quiz/submit', submission);
    return response.data;
  },

  async getQuizStats(patientId) {
    const url = patientId ? `/quiz/stats?patient_id=${encodeURIComponent(patientId)}` : '/quiz/stats';
    const response = await apiClient.get(url);
    return response.data;
  }
};

export default quizService;
