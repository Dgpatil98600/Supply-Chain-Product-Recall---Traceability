import { fileURLToPath } from 'node:url'
import { startReplica } from './replica.js'

const directory = fileURLToPath(new URL('../.local/mongo', import.meta.url))
try {
  const replica = await startReplica(directory, 27181)
  console.log('RecallChain replica set ready on 127.0.0.1:27181. Press Ctrl+C to stop.')
  process.once('SIGINT', replica.stop)
  process.once('SIGTERM', replica.stop)
  replica.child.once('exit', (code) => {
    process.exitCode = code ?? 1
  })
} catch (error) {
  console.error(error.code === 'EADDRINUSE'
    ? 'Port 27181 is in use. If the RecallChain replica set is already running, keep it open and start the API.'
    : 'MongoDB failed to start. Check mongod on PATH and backend/.local/mongo/mongod.log.')
  process.exitCode = 1
}
