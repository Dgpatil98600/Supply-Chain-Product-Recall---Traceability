import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'

// Socket events are invalidations only. The server signals readiness after the
// site room has been joined so no change can slip past the reconnect fetch.
export function useLiveUpdates(refresh, failed) {
  const [connection, setConnection] = useState('Connecting')
  useEffect(() => {
    const socket = io({ transports: ['websocket'], autoConnect: false })
    const offline = () => {
      socket.disconnect()
      setConnection('Offline')
    }
    const recover = () => {
      if (!navigator.onLine) return offline()
      if (!socket.connected) {
        setConnection('Reconnecting')
        socket.connect()
      }
      refresh()
    }
    socket.on('ready', () => {
      setConnection('Live')
      refresh()
    })
    socket.on('changed', refresh)
    socket.on('disconnect', (reason) => {
      setConnection(navigator.onLine ? 'Reconnecting' : 'Offline')
      if (reason === 'io server disconnect') refresh()
    })
    socket.on('connect_error', (err) => {
      setConnection(navigator.onLine ? 'Reconnecting' : 'Offline')
      if (err.message === 'Unauthorized') refresh()
    })
    if (navigator.onLine) socket.connect()
    else offline()
    window.addEventListener('online', recover)
    window.addEventListener('offline', offline)
    window.addEventListener('focus', recover)
    // Socket.IO retries transport failures, but not rejected handshakes.
    const timer = setInterval(() => {
      if (navigator.onLine && !socket.connected) recover()
    }, 15000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', recover)
      window.removeEventListener('offline', offline)
      window.removeEventListener('focus', recover)
      socket.off()
      socket.disconnect()
    }
  }, [refresh])

  useEffect(() => {
    if (!failed) return
    const timer = setInterval(() => {
      if (navigator.onLine) refresh()
    }, 10000)
    return () => clearInterval(timer)
  }, [failed, refresh])
  return connection
}
