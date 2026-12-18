import apiClient from './apiClient';
import { setLanguage } from '../i18n';

const SAMPLE_KEY = 'masthishq.sample';

const saveSession = (data) => {
  const { access_token, role, name, preferred_name, onboarding_completed } = data;
  if (access_token) {
    localStorage.setItem('token', access_token);
    localStorage.setItem('role', role);
    if (name) localStorage.setItem('name', name);
    if (preferred_name) localStorage.setItem('preferred_name', preferred_name);
    localStorage.setItem('onboarding_completed', onboarding_completed ? 'true' : 'false');
    // The account's language wins, except a brand-new account's default: then
    // the language chosen on this device is kept (and saved on the account).
    if (data.language && !(data.is_new && data.language === 'en')) setLanguage(data.language, { remote: false });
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

  // "Try it with a sample family": a private, ready-filled family (Asha, the
  // patient, and Priya, her daughter) made for this visitor and deleted after
  // 24 hours. Both sign-ins are kept so the visitor can switch views.
  async startSample(role = 'patient') {
    let timezone;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* server default */ }
    const response = await apiClient.post('/auth/sample', { timezone });
    const { patient, caregiver, expires_at } = response.data;
    localStorage.setItem(SAMPLE_KEY, JSON.stringify({ patient, caregiver, expires_at }));
    return saveSession(role === 'caregiver' ? caregiver : patient);
  },

  /** The sample family this browser is using, or null. */
  getSample() {
    try {
      const sample = JSON.parse(localStorage.getItem(SAMPLE_KEY) || 'null');
      if (sample && new Date(sample.expires_at) > new Date()) return sample;
    } catch { /* ignore */ }
    localStorage.removeItem(SAMPLE_KEY);
    return null;
  },

  /** Switch between the sample patient's and caregiver's view. */
  switchSampleRole(role) {
    const sample = this.getSample();
    if (!sample?.[role]) return null;
    return saveSession(sample[role]);
  },

  logout() {
    localStorage.removeItem(SAMPLE_KEY);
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
