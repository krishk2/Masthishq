import { reminderService } from '../services/reminderService';

export const urlBase64ToUint8Array = (base64String) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
};

export const isPushSupported = () => {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
};

// Fired whenever this device's alerts are turned on or off, so every bell and prompt agrees.
export const PUSH_CHANGED_EVENT = 'masthishq:push-changed';
const announcePushChange = () => window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));

const isIOS = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalledApp = () =>
    window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

/**
 * Why alerts can't be turned on here, or null if they can:
 *  'insecure'    page opened over plain http on an address other than localhost
 *  'ios-install' iPhone/iPad: alerts only work once the app is added to the Home Screen
 *  'unsupported' this browser has no web push
 *  'denied'      the person (or the browser) blocked notifications for this site
 */
export const getPushBlocker = () => {
    if (!window.isSecureContext) return 'insecure';
    if (isIOS() && !isInstalledApp()) return 'ios-install';
    if (!isPushSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    return null;
};

export const PUSH_BLOCKER_MESSAGES = {
    insecure: `Alerts need a secure address. This page is open at ${typeof location !== 'undefined' ? location.host : 'this address'} over plain http, so the browser won't show notifications. On this computer open it at localhost; on a phone use the https address.`,
    'ios-install': 'On iPhone and iPad, first add Masthishq to your Home Screen (tap Share, then "Add to Home Screen"), open it from there, then turn on alerts.',
    unsupported: "This browser can't show reminder alerts. Try Chrome, Edge or Firefox; reminders still pop up while Masthishq is open.",
    denied: 'Notifications are blocked for this site. Click the icon to the left of the web address, set Notifications to Allow, then reload the page.',
};

export const checkPushStatus = async () => {
    if (!isPushSupported()) return false;
    if (Notification.permission !== 'granted') return false;
    try {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        if (!reg) return false;
        const sub = await reg.pushManager.getSubscription();
        return !!sub;
    } catch {
        return false;
    }
};

export const subscribeToPush = async () => {
    // Callers explain the reason to the person (see getPushBlocker).
    if (getPushBlocker()) return false;

    try {
        // 1. Ask for permission (must run straight from a click)
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            console.warn("Notification permission not granted:", permission);
            return false;
        }

        // 2. Register Service Worker & Wait until ready
        await navigator.serviceWorker.register('/sw.js');
        const registration = await navigator.serviceWorker.ready;
        console.log("SW Registered and Ready:", registration);

        // 3. Get VAPID Public Key from Backend
        const keyData = await reminderService.getVapidKey();
        const publicKey = keyData?.public_key;

        if (!publicKey) {
            console.error("No VAPID public key returned from server.");
            alert("Could not retrieve notification keys from server.");
            return false;
        }

        // 4. Invalidate old subscription if any
        const existingSub = await registration.pushManager.getSubscription();
        if (existingSub) {
            console.log("Unsubscribing previous subscription...");
            await existingSub.unsubscribe();
        }

        // 5. Subscribe to Push Manager
        const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey)
        });

        // 6. Send Subscription to Backend (serialized cleanly)
        const subData = subscription.toJSON ? subscription.toJSON() : JSON.parse(JSON.stringify(subscription));
        await reminderService.subscribe(subData);
        console.log("✅ Push successfully subscribed and saved to backend!", subData);
        announcePushChange();
        return true;
    } catch (error) {
        console.error("Push Subscription Error:", error);
        return false;
    }
};

// After sign-in: if this browser already allowed notifications, register the
// device for the account that just signed in (it may have belonged to someone else).
export const resubscribeIfGranted = async () => {
    if (!isPushSupported() || Notification.permission !== 'granted') return false;
    try {
        await navigator.serviceWorker.register('/sw.js');
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            const { public_key: publicKey } = await reminderService.getVapidKey();
            if (!publicKey) return false;
            sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey)
            });
        }
        await reminderService.subscribe(sub.toJSON());
        announcePushChange();
        return true;
    } catch (error) {
        console.warn("Push re-subscribe note:", error);
        return false;
    }
};

// On sign-out: stop this device receiving the signed-out user's reminders.
// Must run while the token is still saved.
export const unsubscribeFromPush = async () => {
    if (!isPushSupported()) return;
    try {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg && await reg.pushManager.getSubscription();
        if (!sub) return;
        try {
            await reminderService.unsubscribe(sub.endpoint);
        } finally {
            await sub.unsubscribe();
            announcePushChange();
        }
    } catch (error) {
        console.warn("Push unsubscribe note:", error);
    }
};

export const sendTestPush = async () => {
    try {
        const res = await reminderService.sendTestNotification();
        return res;
    } catch (err) {
        console.error("Test push notification error:", err);
        throw err;
    }
};
