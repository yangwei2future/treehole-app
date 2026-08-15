export function listItems(value) {
  if (Array.isArray(value)) return value;
  return Array.isArray(value?.items) ? value.items : [];
}

export function displayError(error, fallback = '没有连上服务。内容还在，稍后再试。') {
  return error?.message || fallback;
}

export function relativeTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  return `${Math.floor(minutes / 1440)} 天前`;
}

export function fieldValue(object, ...names) {
  for (const name of names) if (object?.[name] !== undefined && object?.[name] !== null) return object[name];
  return undefined;
}
