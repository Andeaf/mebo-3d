import { inflateSync } from 'node:zlib'

const refIn = (dictionary, key) => new RegExp(`/${key}\\s+(\\d+) 0 R`).exec(dictionary)?.[1]

function objectsOf(raw) {
  const objects = new Map()
  const start = /(?:^|\n)(\d+) 0 obj\s/g
  for (let match = start.exec(raw); match !== null; match = start.exec(raw)) {
    const from = match.index + match[0].length
    const end = raw.indexOf('endobj', from)
    const stream = raw.indexOf('stream', from)
    if (stream === -1 || stream > end) {
      objects.set(match[1], { dictionary: raw.slice(from, end) })
      continue
    }
    const dictionary = raw.slice(from, stream)
    const dataFrom = stream + (raw.startsWith('\r\n', stream + 6) ? 8 : 7)
    const length = Number(/\/Length (\d+)/.exec(dictionary)[1])
    const bytes = Buffer.from(raw.slice(dataFrom, dataFrom + length), 'latin1')
    objects.set(match[1], {
      dictionary,
      data: dictionary.includes('/FlateDecode') ? inflateSync(bytes).toString('latin1') : bytes.toString('latin1')
    })
    start.lastIndex = dataFrom + length
  }
  return objects
}

const unicode = (hex) => Buffer.from(hex, 'hex').swap16().toString('utf16le')

function characterMap(cmap) {
  const map = new Map()
  for (const [, block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, code, text] of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(code, 16), unicode(text))
    }
  }
  for (const [, block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, from, to, text] of block.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const first = parseInt(from, 16)
      for (let code = first; code <= parseInt(to, 16); code += 1) {
        map.set(code, String.fromCharCode(parseInt(text, 16) + code - first))
      }
    }
  }
  return map
}

function fontsOf(objects, page) {
  const resourcesRef = refIn(page, 'Resources')
  const resources = resourcesRef === undefined ? page : objects.get(resourcesRef).dictionary
  const list = /\/Font\s*<<([\s\S]*?)>>/.exec(resources)?.[1] ?? ''
  return new Map(
    [...list.matchAll(/\/(\S+)\s+(\d+) 0 R/g)].map(([, name, id]) => {
      const { dictionary } = objects.get(id)
      const cmap = refIn(dictionary, 'ToUnicode')
      return [
        name,
        {
          digits: dictionary.includes('/Type0') ? 4 : 2,
          map: cmap === undefined ? new Map() : characterMap(objects.get(cmap).data)
        }
      ]
    })
  )
}

function textOf(content, fonts) {
  let font = null
  let text = ''
  for (const [token, name] of content.matchAll(/\/(\S+) [\d.]+ Tf|<[0-9A-Fa-f]+>|\bBT\b/g)) {
    if (token === 'BT') {
      text += '\n'
    } else if (name !== undefined) {
      font = fonts.get(name)
    } else if (font !== null) {
      const codes = token.slice(1, -1).match(new RegExp(`.{${font.digits}}`, 'g')) ?? []
      text += codes.map((code) => font.map.get(parseInt(code, 16)) ?? '\uFFFD').join('')
    }
  }
  return text
}

export function pdfPages(bytes) {
  const objects = objectsOf(bytes.toString('latin1'))
  const root = [...objects.values()].find(({ dictionary }) => /\/Type\s*\/Catalog/.test(dictionary))
  const pagesOf = (id) => {
    const { dictionary } = objects.get(id)
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(dictionary)
    return kids === null
      ? [dictionary]
      : [...kids[1].matchAll(/(\d+) 0 R/g)].flatMap(([, kid]) => pagesOf(kid))
  }
  return pagesOf(refIn(root.dictionary, 'Pages')).map((page) =>
    textOf(objects.get(refIn(page, 'Contents')).data, fontsOf(objects, page))
  )
}
