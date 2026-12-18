// Code for each signed-in screen, loaded on first use (see React.lazy in App.jsx).
export const views = {
  chat: () => import('./components/ChatInterface'),
  enrollment: () => import('./components/EnrollmentForm'),
  avatar: () => import('./components/AvatarCanvas'),
  onboarding: () => import('./components/PatientOnboarding'),
  caregiver: () => import('./pages/CaregiverDashboard'),
  quiz: () => import('./components/PatientQuiz'),
  circle: () => import('./components/CareCirclePanel'),
};

const idle = (fn) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500);

// After sign-in, fetch the screens this person is likely to open next while the
// browser is idle, so opening them feels instant.
export function prefetchViewsFor(role) {
  const wanted = role === 'caregiver'
    ? [views.caregiver, views.circle]
    : [views.chat, views.avatar, views.onboarding, views.quiz];
  idle(() => wanted.forEach((load) => load().catch(() => {})));
}
