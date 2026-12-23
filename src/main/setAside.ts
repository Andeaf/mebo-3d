import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { codeOf, retryWhileLocked } from './fileQueue'

async function exists(path: string): Promise<boolean> {
  try {
    await fs.lstat(path)
    return true
  } catch (error) {
    if (codeOf(error) === 'ENOENT') {
      return false
    }
    throw error
  }
}

export async function setAsideDamaged(
  folder: string,
  path: string,
  nameOf: (number: number) => string
): Promise<string> {
  let number = 1
  while (await exists(join(folder, nameOf(number)))) {
    number += 1
  }
  const damagedPath = join(folder, nameOf(number))
  await retryWhileLocked(() => fs.rename(path, damagedPath))
  return damagedPath
}
