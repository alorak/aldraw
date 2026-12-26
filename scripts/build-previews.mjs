// Her gömülü set için panelde kategori simgesi olarak kullanılacak tek ikonu ayrı, küçük bir dosyaya yazar.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const outDir = new URL('../src/icons/generated/', import.meta.url).pathname
const picks = {
  'affinity-square': 'affinity:sq:router',
  'affinity-naked': 'affinity:naked:router',
  carbon: 'carbon:bare-metal-server',
  k8s: 'k8s:pod',
  'simple-icons': 'si:github',
}
const previews = {}
for (const [set, id] of Object.entries(picks)) {
  const list = JSON.parse(readFileSync(join(outDir, `${set}.json`), 'utf8'))
  const icon = list.find((i) => i.id === id) ?? list[0]
  previews[set] = { id: icon.id, name: icon.name, svg: icon.svg, w: icon.w, h: icon.h }
}
writeFileSync(join(outDir, 'previews.json'), JSON.stringify(previews))
console.log('previews', Object.keys(previews).length)
