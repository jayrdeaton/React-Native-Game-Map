// The phone's files for useSeaFloor's test, in memory: only what it uses of expo-file-system.
export const files = new Map<string, string>()
export const folders = new Set<string>()
// Set to have a copy fail, as it does with no room left.
export const disk = { full: false }

const join = (parts: (string | { uri: string })[]) => parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/')

export class Directory {
  uri: string
  constructor(...parts: (string | Directory)[]) {
    this.uri = join(parts)
  }
  get exists() {
    return folders.has(this.uri)
  }
  create() {
    if (this.exists) throw new Error('The folder is already there')
    folders.add(this.uri)
  }
  delete() {
    folders.delete(this.uri)
    for (const uri of [...files.keys()]) if (uri.startsWith(`${this.uri}/`)) files.delete(uri)
  }
}

export class File {
  uri: string
  constructor(...parts: (string | Directory)[]) {
    this.uri = join(parts)
  }
  get exists() {
    return files.has(this.uri)
  }
  async copy(to: File) {
    if (disk.full) throw new Error('No room left')
    files.set(to.uri, files.get(this.uri)!)
  }
  rename(name: string) {
    const to = this.uri.replace(/[^/]*$/, name)
    files.set(to, files.get(this.uri)!)
    files.delete(this.uri)
    this.uri = to
  }
}

export const Paths = { document: new Directory('file:///app/files') }
