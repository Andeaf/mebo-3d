const { app, dialog, ipcMain, shell } = require('electron')
const { mkdirSync } = require('node:fs')
const { join, resolve } = require('node:path')

const expected = process.env.MEBO_E2E_USER_DATA
if (!expected || resolve(app.getPath('userData')) !== resolve(expected)) {
  console.error('e2e: refusing to run outside the temporary user-data-dir: ' + app.getPath('userData'))
  process.exit(99)
}

const temp = join(expected, 'temp')
mkdirSync(temp, { recursive: true })
app.setPath('temp', temp)

const state = {
  answers: JSON.parse(process.env.MEBO_E2E_ANSWERS || '{}'),
  calls: [],
  writeDelayMs: 0
}
globalThis.__mebo = state

const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, listener) =>
  handle(
    channel,
    channel !== 'project:write'
      ? listener
      : async (...args) => {
          const result = await listener(...args)
          await new Promise((done) => setTimeout(done, state.writeDelayMs))
          return result
        }
  )

function answer(kind, args) {
  const options = args[args.length - 1]
  const queue = state.answers[kind] || []
  const value = queue.length > 0 ? queue.shift() : undefined
  state.calls.push({ kind, options, value, answered: value !== undefined })
  return { options, value }
}

dialog.showMessageBox = async (...args) => {
  const { options, value } = answer('message', args)
  if (value === 'hold') {
    return new Promise((done) => {
      state.release = (response) => done({ response, checkboxChecked: false })
    })
  }
  return { response: value === undefined ? (options.cancelId ?? 0) : value, checkboxChecked: false }
}
dialog.showOpenDialog = async (...args) => {
  const { value } = answer('open', args)
  return value === undefined ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [value] }
}
dialog.showSaveDialog = async (...args) => {
  const { value } = answer('save', args)
  return value === undefined ? { canceled: true, filePath: '' } : { canceled: false, filePath: value }
}
shell.openPath = async (path) => {
  const { value } = answer('openPath', [path])
  return value ?? ''
}
