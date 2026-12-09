/*
 * Añadido al service worker (ver vite.config.ts → importScripts).
 *
 * La app nueva decide cuándo cambiar de versión. Pero si las ventanas abiertas
 * llevan una versión antigua, que no sabe hacerlo, la versión nueva se
 * quedaría esperando para siempre. Aquí se pregunta a cada ventana: si
 * ninguna contesta (todas son antiguas), la nueva entra ya y las recarga.
 * Pasa al abrir la app, no a mitad de una lectura.
 */
let forced = false

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Primera instalación: no hay versión anterior que sustituir.
      if (!self.registration.active) return
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (!clients.length) return
      const answers = await Promise.all(
        clients.map(
          (client) =>
            new Promise((resolve) => {
              const channel = new MessageChannel()
              const timer = setTimeout(() => resolve(false), 3000)
              channel.port1.onmessage = () => {
                clearTimeout(timer)
                resolve(true)
              }
              try {
                client.postMessage({ type: 'LUDO_PING' }, [channel.port2])
              } catch {
                resolve(false)
              }
            }),
        ),
      )
      if (answers.every((a) => !a)) {
        forced = true
        await self.skipWaiting()
      }
    })(),
  )
})

self.addEventListener('activate', (event) => {
  if (!forced) return
  // Tomar el control ya, pero recargar las ventanas *después* de activarse:
  // mientras dura la activación las peticiones quedan en espera y esperar
  // aquí a la recarga sería esperar a uno mismo.
  event.waitUntil(self.clients.claim())
  setTimeout(async () => {
    const clients = await self.clients.matchAll({ type: 'window' })
    for (const client of clients) client.navigate(client.url).catch(() => undefined)
  }, 50)
})
