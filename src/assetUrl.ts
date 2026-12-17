declare const __ASSET_URLS__: Record<string, string>

export function assetUrl(path: string) {
  // Only builds inject the URL table. Dev and Node tests read public paths directly.
  if (typeof __ASSET_URLS__ === 'undefined') return `./${path}`
  const url = __ASSET_URLS__[path]
  if (!url) throw new Error(`Missing 3D asset: ${path}`)
  return url
}
