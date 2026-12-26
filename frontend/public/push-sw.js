// Nạp vào service worker của PWA (vite.config.ts, workbox.importScripts)
self.addEventListener('push', (event) => {
  const { id, title, body, link } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, { body, tag: id, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png', data: link || '/' }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data, self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      const open = list.find((c) => 'navigate' in c)
      return open ? open.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url)
    }),
  )
})
