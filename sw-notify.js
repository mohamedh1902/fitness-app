// Opens the app (at the reminder's page) when a reminder notification is tapped.
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const to = (e.notification.data && e.notification.data.to) || '/'
  const url = new URL('./#' + to, self.registration.scope).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus() } }
    return self.clients.openWindow(url)
  }))
})
