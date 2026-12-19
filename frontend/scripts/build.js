// Keep React and the JSX transform in the same mode, even in development shells.
process.env.NODE_ENV = 'production'
const { build } = await import('vite')
await build()
