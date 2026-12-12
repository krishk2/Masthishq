import apiClient from './apiClient';

export const authService = {
  async login(username, password) {
    const params = new URLSearchParams();
    params.append('username', username.trim());
    params.append('password', password);
    const response = await apiClient.post('/auth/login', params, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    const { access_token, role, name, preferred_name, onboarding_completed } = response.data;
    if (access_token) {
      localStorage.setItem('token', access_token);
      localStorage.setItem('role', role);
      if (name) localStorage.setItem('name', name);
      if (preferred_name) localStorage.setItem('preferred_name', preferred_name);
      localStorage.setItem('onboarding_completed', onboarding_completed ? 'true' : 'false');
    }
    return response.data;
  },

  async register(email, password, fullName, role, extra = {}) {
    const response = await apiClient.post('/auth/register', {
      email,
      password,
      full_name: fullName,
      role,
      ...extra
    });
    return response.data;
  },

  async updateProfile(profileData) {
    const response = await apiClient.put('/auth/profile', profileData);
    if (profileData.onboarding_completed !== undefined) {
      localStorage.setItem('onboarding_completed', profileData.onboarding_completed ? 'true' : 'false');
    }
    if (profileData.preferred_name) {
      localStorage.setItem('preferred_name', profileData.preferred_name);
    }
    if (profileData.full_name) {
      localStorage.setItem('name', profileData.full_name);
    }
    return response.data;
  },

  async getMe() {
    const response = await apiClient.get('/auth/me');
    return response.data;
  },

  logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('name');
    localStorage.removeItem('preferred_name');
    localStorage.removeItem('onboarding_completed');
  },

  getToken() {
    return localStorage.getItem('token');
  },

  getRole() {
    return localStorage.getItem('role');
  },

  getName() {
    return localStorage.getItem('name') || '';
  },

  getPreferredName() {
    return localStorage.getItem('preferred_name') || localStorage.getItem('name') || 'Friend';
  },

  isAuthenticated() {
    return !!localStorage.getItem('token');
  },

  isOnboardingCompleted() {
    return localStorage.getItem('onboarding_completed') === 'true';
  },

  setOnboardingCompleted(val = true) {
    localStorage.setItem('onboarding_completed', val ? 'true' : 'false');
  }
};

export default authService;
