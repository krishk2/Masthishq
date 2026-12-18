import { getLanguage } from '../i18n';
import apiClient from './apiClient';

export const chatService = {
  async sendQuery(text) {
    const response = await apiClient.post('/chat/query', { text, language: getLanguage() });
    return response.data;
  }
};

export default chatService;
