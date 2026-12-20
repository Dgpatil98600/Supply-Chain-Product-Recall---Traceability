import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
export const digest = (text) => createHash('sha256').update(text).digest('hex')

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return salt + '.' + (await derive(password, salt, 64)).toString('hex')
}

export async function matchesPassword(password, passwordHash) {
  const [salt, hash] = passwordHash?.split('.') ?? ['unknown']
  const actual = await derive(password, salt, 64)
  return !!hash && timingSafeEqual(actual, Buffer.from(hash, 'hex'))
}
