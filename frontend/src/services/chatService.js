import apiClient from './apiClient';

export const chatService = {
  async sendQuery(text) {
    const response = await apiClient.post('/chat/query', { text });
    return response.data;
  }
};

export default chatService;
