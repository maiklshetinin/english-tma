// Обновляет дерево папок в README.md (между маркерами <!-- tree:start --> и <!-- tree:end -->).
//   node src/pages/update-tree.mjs            — без тестов (короче)
//   node src/pages/update-tree.mjs --tests    — вместе с *.test.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const withTests = process.argv.includes('--tests')
const skip = (name) => name === 'node_modules' || name === 'README.md' || name === 'update-tree.mjs' || (!withTests && /\.test\.[jt]s$/.test(name))

function walk(dir, prefix = '') {
  const items = readdirSync(dir, { withFileTypes: true }).filter((e) => !skip(e.name))
    .sort((a, b) => (b.isDirectory() - a.isDirectory()) || a.name.localeCompare(b.name))     // сначала папки, потом файлы
  return items.flatMap((e, i) => {
    const last = i === items.length - 1
    const line = prefix + (last ? '└── ' : '├── ') + e.name + (e.isDirectory() ? '/' : '')
    return e.isDirectory() ? [line, ...walk(join(dir, e.name), prefix + (last ? '    ' : '│   '))] : [line]
  })
}

const tree = ['pages/', ...walk(here)].join('\n')
const file = join(here, 'README.md')
const text = readFileSync(file, 'utf8')
const re = /(<!-- tree:start -->)[\s\S]*?(<!-- tree:end -->)/
if (!re.test(text)) { console.error('В README.md нет маркеров <!-- tree:start --> / <!-- tree:end -->'); process.exit(1) }
writeFileSync(file, text.replace(re, `$1\n\`\`\`\n${tree}\n\`\`\`\n$2`))
console.log(`Дерево обновлено (${tree.split('\n').length} строк${withTests ? ', с тестами' : ', без тестов'})`)
