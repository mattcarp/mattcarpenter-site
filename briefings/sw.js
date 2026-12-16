let changes = Promise.resolve()

function updateBadge(id) {
  if (!self.navigator?.setAppBadge) return
  changes = changes.then(async () => {
    const cache = await self.caches.open('mc-briefs-badge-v1')
    const key = '/briefings/.badge-count'
    const prior = await cache.match(key)
    const state = prior ? await prior.json() : {last:'', count:0}
    if (!id) {
      state.count = 0
    } else if (id > state.last) {
      state.last = id
      state.count++
    }
    await cache.put(key, new Response(JSON.stringify(state)))
    if (state.count) await self.navigator.setAppBadge(state.count)
    else await self.navigator.clearAppBadge()
  }).catch(error => console.error('Cannot update the Briefs badge', error))
  return changes
}

self.addEventListener('message', event => {
  if (event.data === 'briefs-open') event.waitUntil(updateBadge())
})

self.addEventListener('push', event => {
  const item = event.data.json()
  event.waitUntil(Promise.all([self.registration.showNotification("Mattie's Daily Briefing", {
    body:item.body, data:item.id, tag:item.id, silent:true, icon:'/briefings/newspaper-192.png'
  }), updateBadge(item.id)]))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const id = event.notification.data
  const path = '/briefings/' + (/^b-\d{12}(-\d+)?$/.test(id) ? '#' + id : '')
  event.waitUntil(self.clients.openWindow(new URL(path, self.location.origin).href))
})
