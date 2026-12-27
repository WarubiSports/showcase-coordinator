// The organizer link carries its key in the address (/event/<slug>/organizer?key=…), and that key opens contact data
// and photos of minors. It must not end up in Sentry or PostHog. Dependency-free, so both Sentry setups and node
// --test load it.

export const isOrganizerPage = (pathname: string): boolean => /^\/event\/[^/]+\/organizer\/?$/.test(pathname)

// Blanks every key=… in a Sentry event (address, query string, breadcrumbs, spans). Sentry's own processing data can
// point back at itself and never leaves the server, so it is passed on as it is.
export const withoutLinkKey = <T extends object>(event: T): T => {
  const { sdkProcessingMetadata, ...sent } = event as T & { sdkProcessingMetadata?: unknown }
  const clean = JSON.parse(JSON.stringify(sent).replace(/key(=|%3D)[\w-]+/gi, 'key$1removed'))
  return (sdkProcessingMetadata === undefined ? clean : { ...clean, sdkProcessingMetadata }) as T
}
