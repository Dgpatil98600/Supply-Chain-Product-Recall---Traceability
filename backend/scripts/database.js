import { resolve } from 'node:path'
import { startReplica } from './replica.js'

const replica = await startReplica(resolve('.local/mongo'), 27181)
console.log('RecallChain replica set ready on 127.0.0.1:27181. Press Ctrl+C to stop.')
process.once('SIGINT', replica.stop)
process.once('SIGTERM', replica.stop)
replica.child.once('exit', (code) => {
  process.exitCode = code ?? 1
})
