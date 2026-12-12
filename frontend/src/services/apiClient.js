import axios from 'axios';

const getApiBase = () => {
  if (import.meta.env.VITE_API_BASE) {
    return import.meta.env.VITE_API_BASE;
  }
  if (typeof window !== 'undefined') {
    // Vite dev server ports (5173, 5174): use relative path so Vite proxy forwards to backend
    if (window.location.port === '5173' || window.location.port === '5174') {
      return '/api/v1';
    }
    // Served directly by backend or production domain
    if (window.location.port === '7860' || window.location.port === '8000' || !window.location.port) {
      return '/api/v1';
    }
    return `http://${window.location.hostname}:7860/api/v1`;
  }
  return 'http://localhost:7860/api/v1';
};

export const apiClient = axios.create({
  baseURL: getApiBase(),
});

// Request interceptor: automatically attach Authorization header if token exists
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Fired when the server rejects the saved token (expired, or the account is
// gone). App listens for it and sends the user back to sign in.
export const UNAUTHORIZED_EVENT = 'masthishq:unauthorized';

const AUTH_KEYS = ['token', 'role', 'name', 'preferred_name', 'onboarding_completed'];

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');
    if (error.response?.status === 401 && !isAuthAttempt && localStorage.getItem('token')) {
      AUTH_KEYS.forEach((k) => localStorage.removeItem(k));
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

export default apiClient;
