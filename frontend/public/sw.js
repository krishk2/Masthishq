/* global clients */
self.addEventListener('push', function (event) {
    let data = { title: "Masthishq Reminder 🔔", body: "You have a new reminder." };
    if (event.data) {
        try {
            data = event.data.json();
        } catch {
            data = { title: "Masthishq Reminder 🔔", body: event.data.text() };
        }
    }
    const options = {
        body: data.body || "You have a new scheduled reminder.",
        icon: data.icon || '/icon-192.png',
        image: data.image || null,
        vibrate: [100, 50, 100],
        badge: '/favicon-32.png',
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1,
            url: data.url || '/'
        }
    };
    event.waitUntil(
        self.registration.showNotification(data.title || "Masthishq Reminder 🔔", options)
    );
});

self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
            for (let client of windowClients) {
                if ('focus' in client) {
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow('/');
            }
        })
    );
});
