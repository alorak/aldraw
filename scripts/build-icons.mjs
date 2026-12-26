// Gömülü ikon setlerini kaynak klasörlerden üretir: node scripts/build-icons.mjs <kaynak-kök>
// Beklenen yapı: <kök>/affinity (ecceman/affinity), <kök>/carbon (@carbon/icons paketi),
// <kök>/k8s (kubernetes/community deposu), <kök>/simple-icons (simple-icons paketi)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'
import { optimize } from 'svgo'

const root = process.argv[2]
if (!root) {
  console.error('Kullanım: node scripts/build-icons.mjs <kaynak-kök>')
  process.exit(1)
}
const outDir = new URL('../src/icons/generated/', import.meta.url).pathname
mkdirSync(outDir, { recursive: true })

function clean(svg) {
  const out = optimize(svg, {
    multipass: true,
    plugins: [
      { name: 'preset-default', params: { overrides: { cleanupIds: { minify: true } } } },
      'removeDimensions',
      { name: 'removeAttrs', params: { attrs: ['serif:id', 'xmlns:serif', 'data-name'] } },
      { name: 'removeScripts' },
    ],
  }).data
  const vb = out.match(/viewBox="([^"]+)"/)
  if (!vb) throw new Error('viewBox yok')
  const [, , w, h] = vb[1].split(/[\s,]+/).map(Number)
  const withSize = out.replace('<svg', `<svg width="${w}" height="${h}"`)
  return { svg: withSize, w, h }
}

function titleize(s) {
  return s
    .replace(/\.svg$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function writeSet(id, icons) {
  writeFileSync(join(outDir, `${id}.json`), JSON.stringify(icons))
  console.log(id, icons.length)
}

// affinity: square/blue (renkli) + naked (tek renk)
{
  const base = join(root, 'affinity', 'svg')
  const icons = []
  for (const f of readdirSync(join(base, 'square', 'blue')).sort()) {
    const name = f.replace(/^sq_/, '').replace(/_blue\.svg$/, '')
    icons.push({ id: `affinity:sq:${name}`, name: titleize(name), ...clean(readFileSync(join(base, 'square', 'blue', f), 'utf8')) })
  }
  writeSet('affinity-square', icons)
  const naked = []
  for (const f of readdirSync(join(base, 'naked')).sort()) {
    const name = f.replace(/\.svg$/, '')
    naked.push({ id: `affinity:naked:${name}`, name: titleize(name), ...clean(readFileSync(join(base, 'naked', f), 'utf8')) })
  }
  writeSet('affinity-naked', naked)
}

// IBM Carbon: altyapı seçkisi (32px)
{
  const names = `server--dns server--proxy bare-metal-server virtual-machine instance--virtual virtual-desktop
  data--base data--center database--postgreSQL database--redis database--mongodb database--backups
  cloud cloud-services cloud-app cloud--monitoring cloud--logging virtual-private-cloud private-network
  network--1 network--2 network--3 network--enterprise network--public network-interface hybrid-networking
  router router--wifi switch-layer-2 switch-layer-3 firewall firewall--classic gateway gateway--vpn gateway--api gateway--security
  load-balancer--application load-balancer--network load-balancer--global VPN vpn--connection dns-services content-delivery-network
  kubernetes kubernetes--pod kubernetes--worker-node kubernetes--control-plane-node container--engine container-registry container--image
  object-storage block-storage file--storage storage-pool volume--block-storage
  security locked unlocked hardware-security-module user user--multiple user--admin group--security
  laptop mobile terminal api wifi wifi--controller application--virtual`.split(/\s+/).filter(Boolean)
  const dir = join(root, 'carbon', 'svg', '32')
  const icons = []
  for (const n of names) {
    const p = join(dir, `${n}.svg`)
    if (!existsSync(p)) { console.warn('carbon yok:', n); continue }
    icons.push({ id: `carbon:${n}`, name: titleize(n), ...clean(readFileSync(p, 'utf8')) })
  }
  writeSet('carbon', icons)
}

// Kubernetes community ikonları (etiketli)
{
  const base = join(root, 'k8s', 'icons', 'svg')
  const icons = []
  for (const group of ['control_plane_components', 'infrastructure_components', 'resources']) {
    const dir = join(base, group, 'labeled')
    for (const f of readdirSync(dir).sort()) {
      const name = basename(f, '.svg')
      icons.push({ id: `k8s:${name}`, name, ...clean(readFileSync(join(dir, f), 'utf8')) })
    }
  }
  writeSet('k8s', icons)
}

// Simple Icons: altyapı logoları seçkisi
{
  const pkg = join(root, 'simple-icons')
  const data = JSON.parse(readFileSync(join(pkg, 'data', 'simple-icons.json'), 'utf8'))
  const list = Array.isArray(data) ? data : data.icons
  const slugs = `linux ubuntu debian redhat docker kubernetes helm nginx apache haproxy traefikproxy postgresql mysql mariadb redis mongodb
  elasticsearch rabbitmq apachekafka git github gitlab jenkins ansible terraform vault consul prometheus grafana vmware proxmox openstack ceph minio
  openvpn wireguard cloudflare pfsense opnsense fortinet paloaltonetworks mikrotik ubiquiti cisco googlecloud python nodedotjs argo`.split(/\s+/).filter(Boolean)
  const icons = []
  for (const s of slugs) {
    const meta = list.find((x) => x.slug === s)
    if (!meta) { console.warn('simple-icons yok:', s); continue }
    const raw = readFileSync(join(pkg, 'icons', `${s}.svg`), 'utf8').replace('<svg', `<svg fill="#${meta.hex}"`)
    icons.push({ id: `si:${s}`, name: meta.title, license: meta.license?.type ?? null, ...clean(raw) })
  }
  writeSet('simple-icons', icons)
}
