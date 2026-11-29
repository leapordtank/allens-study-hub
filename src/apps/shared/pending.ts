// Files dropped, shared or opened with Study Hub wait here until the Import window takes them.
let pending: File[] = [];
export function setPendingFiles(f: File[]): void {
  pending = [...pending, ...f];
}
export function takePendingFiles(): File[] {
  const f = pending;
  pending = [];
  return f;
}

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
