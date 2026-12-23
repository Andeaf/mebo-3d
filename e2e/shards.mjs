import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const folder = join(dirname(fileURLToPath(import.meta.url)), 'scenarios')

export const PARTS = [
  ['arrows', 'companySettings', 'compartments', 'cutlist', 'designs', 'doors', 'drawing', 'leaks', 'quoteExamples', 'quoteLooks'],
  ['fields', 'kitchen', 'layout', 'placement', 'quoteRoute', 'recovery', 'savedPieces', 'texts', 'views', 'widths']
]

export const scenarioFiles = () =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => name.slice(0, -'.mjs'.length))
    .sort()

export function problemsOf(parts, namesByFile) {
  const files = Object.keys(namesByFile)
  const listed = parts.flat()
  const names = files.flatMap((file) => namesByFile[file])
  const twice = (values) => [...new Set(values.filter((value, index) => values.indexOf(value) !== index))]
  return [
    ...files.filter((file) => !listed.includes(file)).map((file) => `${file} is in no part`),
    ...listed.filter((file) => !files.includes(file)).map((file) => `${file} does not exist`),
    ...twice(listed).map((file) => `${file} is in more than one part`),
    ...twice(names).map((name) => `scenario ${name} exists in more than one file`)
  ]
}

export async function loadScenarios() {
  const files = scenarioFiles()
  const modules = await Promise.all(files.map((file) => import(pathToFileURL(join(folder, `${file}.mjs`)))))
  const namesByFile = Object.fromEntries(files.map((file, index) => [file, Object.keys(modules[index])]))
  const problems = problemsOf(PARTS, namesByFile)
  if (problems.length > 0) {
    throw new Error(`the scenarios are not divided well:\n${problems.join('\n')}`)
  }
  return {
    scenarios: Object.assign({}, ...modules),
    partOf: (number) => PARTS[number - 1]?.flatMap((file) => namesByFile[file])
  }
}
