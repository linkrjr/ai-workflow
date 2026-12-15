// The typings from `orca plugin types` carry no Node types; tests and the worker read local files.
declare module 'node:fs' {
  export function readFileSync(path: URL | string, encoding: 'utf8'): string
}
