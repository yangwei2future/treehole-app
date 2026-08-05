const net = require('node:net');

function normalizeIp(value) {
  const first = String(value || '').split(',')[0].trim().replace(/^::ffff:/, '');
  return net.isIP(first) ? first : '';
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '0.0.0.0' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4) return false;
  return parts[0] === 10 || parts[0] === 127 || (parts[0] === 169 && parts[1] === 254) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168);
}

function cleanCity(value) {
  const city = String(value || '').trim().replace(/[\u0000-\u001f]/g, '');
  return city && city.length <= 20 ? city : null;
}

function trimAdministrativeSuffix(value) {
  const location = cleanCity(value);
  if (!location) return null;
  return location.replace(/(?:特别行政区|自治州|自治区|市|区|县)$/u, '') || location;
}

function formatCityDistrict(cityValue, districtValue) {
  const city = trimAdministrativeSuffix(cityValue);
  const district = trimAdministrativeSuffix(districtValue);
  if (!city) return null;
  if (!district || district === city) return city;
  return cleanCity(`${city}${district}`) || city;
}

async function resolveCityFromRequest(req, config, fetchImpl = fetch) {
  if (config.trustProxy) {
    const proxyCity = cleanCity(req.get('cf-ipcity'));
    if (proxyCity) return formatCityDistrict(proxyCity, req.get('x-geo-district'));
  }
  const ip = normalizeIp(req.ip || req.socket?.remoteAddress);
  if (isPrivateIp(ip) || !config.geoIpLookupUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.geoIpTimeoutMs || 2000);
  try {
    const url = config.geoIpLookupUrl.replace('{ip}', encodeURIComponent(ip));
    const response = await fetchImpl(url, { signal:controller.signal, headers:{ Accept:'application/json', 'User-Agent':'treehole-app/1.0' } });
    if (!response.ok) return null;
    const data = await response.json();
    return data.error ? null : formatCityDistrict(data.city, data.district || data.county || data.subdivision);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { cleanCity, formatCityDistrict, isPrivateIp, normalizeIp, resolveCityFromRequest, trimAdministrativeSuffix };
