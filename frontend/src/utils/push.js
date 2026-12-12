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
    if (!isPushSupported()) {
        console.warn("Push notifications or Service Workers not supported in this browser.");
        alert("Push notifications are not supported in this browser.");
        return false;
    }

    try {
        // 1. Check & Request Permission
        if (Notification.permission === 'denied') {
            alert("Notification permission is blocked. Please enable notifications in your browser site settings.");
            return false;
        }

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
