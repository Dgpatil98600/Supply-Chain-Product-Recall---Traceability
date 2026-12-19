import mongoose from 'mongoose'
import { connect, dbName, demo } from '../src/database.js'
import { seed } from './import.js'
import { Problem, ensure } from '../src/domain.js'

const mode = process.argv[2]
try {
  ensure(
    demo &&
      ['demo', 'accounts'].includes(mode) &&
      new RegExp('^recallchain_' + mode + '(_[a-z0-9]+)*$').test(dbName),
    'Set DEMO_LOGIN=true and select a fresh recallchain_' + mode + ' database (optional _suffix).',
  )
  await connect()
  await seed(mode)
  console.log('Created local ' + mode + ' dataset with nine fictional accounts.')
} catch (error) {
  console.error(
    error instanceof Problem
      ? error.message
      : 'Seed failed. Verify replica readiness and configuration. ' + error.name,
  )
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
