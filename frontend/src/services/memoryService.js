import apiClient from './apiClient';

export const memoryService = {
  async recognizePerson(imageBlob) {
    const formData = new FormData();
    formData.append('file', imageBlob, 'capture.jpg');
    const response = await apiClient.post('/recognize/person', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async rememberPerson(data) {
    const formData = new FormData();
    formData.append('name', data.name);
    formData.append('relation', data.relation || 'Acquaintance');
    if (data.notes) formData.append('notes', data.notes);
    if (data.age) formData.append('age', data.age);
    if (data.imageBlob) formData.append('file', data.imageBlob, 'enroll.jpg');
    if (data.audioBlob) formData.append('audio_file', data.audioBlob, 'voice.webm');

    const response = await apiClient.post('/remember/person', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async rememberPatient(data) {
    const formData = new FormData();
    formData.append('name', data.name);
    formData.append('relation', data.relation || 'Acquaintance');
    if (data.notes) formData.append('notes', data.notes);
    if (data.age) formData.append('age', data.age);
    if (data.imageBlob) formData.append('file', data.imageBlob, 'enroll.jpg');
    if (data.audioBlob) formData.append('audio_file', data.audioBlob, 'voice.webm');

    const response = await apiClient.post('/remember/patient', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async rememberObject(data) {
    const formData = new FormData();
    formData.append('name', data.name);
    if (data.notes) formData.append('notes', data.notes);
    if (data.imageBlob) formData.append('file', data.imageBlob, 'object.jpg');

    const response = await apiClient.post('/remember/object', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async findObject(imageBlob) {
    const formData = new FormData();
    formData.append('file', imageBlob, 'query.jpg');
    const response = await apiClient.post('/find/object', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async describeScene({ imageBlob, imageBase64, prompt = "What is in front of me?", detectedObjects = [] }) {
    const formData = new FormData();
    if (imageBlob) formData.append('file', imageBlob, 'scene.jpg');
    if (imageBase64) formData.append('image_base64', imageBase64);
    formData.append('prompt', prompt);
    if (detectedObjects && detectedObjects.length > 0) {
      formData.append('detected_objects', JSON.stringify(detectedObjects));
    }

    const response = await apiClient.post('/vlm/describe', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },

  async getDebugNames() {
    const response = await apiClient.get('/debug/names');
    return response.data;
  }
};

export default memoryService;
