export const LIMIT = 3000;
export const MAX_WATCHES = 40;
export const MINUTES = 15;
export function normalize(value) {
  return String(value ?? '').replace(/\s+/gu, ' ').trim().slice(0, LIMIT);
}
export function pageUrl(value) {
  try {
    const u = new URL(value);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}
export function permissionFor(value) {
  const u = new URL(value);
  return u.protocol + '//' + u.hostname + '/*';
}
export function compare(before, after) {
  const a = normalize(before), b = normalize(after);
  if (a === b) return {changed:false, prefix:a, removed:'', added:'', suffix:''};
  let start = 0, end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length-start && end < b.length-start && a[a.length-1-end] === b[b.length-1-end]) end++;
  return {changed:true, prefix:a.slice(0,start), removed:a.slice(start,a.length-end), added:b.slice(start,b.length-end), suffix:end?a.slice(-end):''};
}
export function applyReading(watch, text, at = Date.now(), source = "live") {
  const next = normalize(text);
  if (!next) return {...watch,lastChecked:at,status:'Section missing or empty; baseline preserved.'};
  if (next === watch.text) return {...watch,lastChecked:at,status:'No change'};
  const history = [{at,before:watch.text,after:next,source},...(watch.history||[])].slice(0,10);
  return {...watch,text:next,lastChecked:at,status:'Changed',history,unread:true};
}
