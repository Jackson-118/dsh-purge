// Refuses to publish when the browser bundle registers itself under a name
// that the host loader will never look up. Runs automatically via
// prepublishOnly; `npm run verify` for a local check.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const source = readFileSync(join(root, 'client.js'), 'utf8')

const match = source.match(/__ModuleLoader__\s*\.\s*load\s*\(\s*\{[\s\S]*?\bid\s*:\s*['"]([^'"]+)['"]/)

if (!match) {
  console.error('verify-bundle: client.js does not call __ModuleLoader__.load({ id: ... })')
  process.exit(1)
}

const id = match[1]
if (id !== pkg.name) {
  console.error(`verify-bundle: client bundle id "${id}" != package name "${pkg.name}"`)
  console.error('The host loader keys factories by package name; this bundle would never activate.')
  process.exit(1)
}

console.log(`verify-bundle: ok, client bundle id "${id}" matches package name`)
