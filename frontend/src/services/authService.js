import apiClient from './apiClient';

const saveSession = (data) => {
  const { access_token, role, name, preferred_name, onboarding_completed } = data;
  if (access_token) {
    localStorage.setItem('token', access_token);
    localStorage.setItem('role', role);
    if (name) localStorage.setItem('name', name);
    if (preferred_name) localStorage.setItem('preferred_name', preferred_name);
    localStorage.setItem('onboarding_completed', onboarding_completed ? 'true' : 'false');
  }
  return data;
};

export const authService = {
  async login(username, password) {
    const params = new URLSearchParams();
    params.append('username', username.trim());
    params.append('password', password);
    const response = await apiClient.post('/auth/login', params, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    return saveSession(response.data);
  },

  // Sign-in options the server offers (e.g. Google client id, or null when Google sign-in is off).
  async getAuthConfig() {
    const response = await apiClient.get('/auth/config');
    return response.data;
  },

  // `credential` is the ID token from Google Identity Services; `role` is used only for new accounts.
  async loginWithGoogle(credential, role) {
    const response = await apiClient.post('/auth/google', { credential, role });
    return saveSession(response.data);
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

  // Care circle: the private group (patient + their caregivers) whose data an account can see.
  async getCircle() {
    const response = await apiClient.get('/auth/circle');
    return response.data;
  },

  async joinCircle(careCode) {
    const response = await apiClient.post('/auth/circle/join', { care_code: careCode.trim() });
    return response.data;
  },

  async leaveCircle() {
    const response = await apiClient.post('/auth/circle/leave');
    return response.data;
  },

  async rotateCareCode() {
    const response = await apiClient.post('/auth/circle/rotate-code');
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
