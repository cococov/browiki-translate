const localImage = /^\/media\/(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9._-]*\.(?:webp|png|gif|jpe?g)$/i;
const imageExtension = /\.(?:webp|png|gif|jpe?g)$/i;

const itemIcon = /^https:\/\/static\.divine-pride\.net\/images\/items\/item\/[1-9]\d*\.png$/;

export function isItemIconSource(source: string) {
  return itemIcon.test(source);
}

export function articleImageSource(source: string) {
  if (localImage.test(source) || isItemIconSource(source)) return source;

  const url = URL.parse(source);
  if (url?.origin !== "https://media.browiki.org" || url.username || url.password || !imageExtension.test(url.pathname)) {
    return undefined;
  }
  return url.href;
}
