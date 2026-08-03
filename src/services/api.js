const BASE = 'http://localhost:3001/api';
let token = '';
export const setToken = (t) => { token = t; };
export const getToken = () => token;

async function request(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (token) opts.headers.Authorization = 'Bearer ' + token;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(BASE + path, opts);
  return res.json();
}

export const auth = {
  login: (phone, code) => request('POST', '/auth/login', { phone, code }),
};
export const user = {
  profile: () => request('GET', '/user/profile'),
  update: (data) => request('PUT', '/user/profile', data),
};
export const posts = {
  list: (filter, page = 1) => request('GET', '/posts?filter=' + filter + '&page=' + page),
  create: (text, max_fishers = 1) => request('POST', '/posts', { text, max_fishers }),
  fish: (id) => request('POST', '/posts/' + id + '/fish'),
};
export const conversations = {
  list: () => request('GET', '/conversations'),
  create: (post_id, text) => request('POST', '/conversations', { post_id, text }),
  messages: (id) => request('GET', '/conversations/' + id + '/messages'),
  send: (id, text) => request('POST', '/conversations/' + id + '/messages', { text }),
};
export const coins = {
  refresh: () => request('POST', '/coins/refresh'),
  ledger: () => request('GET', '/coins/ledger'),
};
export const reports = {
  submit: (target_type, target_id, reason) => request('POST', '/reports', { target_type, target_id, reason }),
};
