(() => {
  const panel = document.querySelector('#alerts')
  const form = document.querySelector('#pair')
  const result = document.querySelector('#result')
  const origin = 'https://briefs.91-99-2-222.sslip.io'
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches
  if (location.hash === '#alerts') panel.open = true
  if (!installed) return
  document.querySelector('#steps').hidden = true
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    result.textContent = 'This device does not support Web Push.'
    return
  }
  function markOpened() {
    if (document.visibilityState !== 'visible') return
    navigator.serviceWorker.ready.then(registration => {
      if (document.visibilityState === 'visible') registration.active?.postMessage('briefs-open')
    })
  }
  document.addEventListener('visibilitychange', markOpened)
  markOpened()
  if (localStorage.getItem('briefs-paired') && Notification.permission === 'granted') {
    result.textContent = 'This iPhone is paired.'
    navigator.serviceWorker.register('/briefings/sw.js').catch(() => {
      result.textContent = 'Cannot load alerts. Reopen Briefs when online.'
    })
    return
  }
  form.hidden = false
  if (!location.hash) panel.open = true
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('button')
    button.disabled = true
    try {
      if (await Notification.requestPermission() !== 'granted') {
        result.textContent = 'Allow notifications for Briefs in Settings.'
        return
      }
      result.textContent = 'Connecting…'
      await navigator.serviceWorker.register('/briefings/sw.js')
      const registration = await navigator.serviceWorker.ready
      const response = await fetch(origin + '/key')
      if (!response.ok) throw new Error()
      const {key} = await response.json()
      const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
      const manager = registration.pushManager
      const subscription = await manager.getSubscription() ||
        await manager.subscribe({userVisibleOnly:true, applicationServerKey:bytes})
      const receipt = await fetch(origin + '/subscribe', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code:document.querySelector('#code').value, subscription})
      })
      if (receipt.status === 403) {
        result.textContent = 'Check the code or request a new one.'
        return
      }
      if (!receipt.ok || !(await receipt.json()).paired) throw new Error()
      localStorage.setItem('briefs-paired', '1')
      form.reset()
      form.hidden = true
      result.textContent = 'This iPhone is paired.'
    } catch {
      result.textContent = 'Pairing failed. Check your connection and try again on iPhone.'
    } finally {
      button.disabled = false
    }
  }
})()
