self.addEventListener('push', event => {
  const item = event.data.json()
  event.waitUntil(self.registration.showNotification("Mattie's Daily Briefing", {
    body:item.body, data:item.id, tag:item.id, silent:true, icon:'/briefings/newspaper-192.png'
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const id = event.notification.data
  const path = '/briefings/' + (/^b-\d{12}(-\d+)?$/.test(id) ? '#' + id : '')
  event.waitUntil(self.clients.openWindow(new URL(path, self.location.origin).href))
})
