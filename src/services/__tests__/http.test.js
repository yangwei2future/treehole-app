import ApiError from '../ApiError';
import { configureHttp, normalizeDto, request } from '../http';

function response(status, body, type = 'application/json') {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => type }, json: jest.fn().mockResolvedValue(body) };
}

describe('HTTP transport', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    configureHttp({ getToken: () => 'demo-token', onUnauthorized: jest.fn() });
  });

  it('normalizes DTO keys and attaches the session token', async () => {
    fetch.mockResolvedValue(response(200, { code: 0, data: { next_cursor: null, items: [{ sender_id: '2' }] } }));
    await expect(request('/posts')).resolves.toEqual({ nextCursor: null, items: [{ senderId: '2' }] });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/posts'), expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer demo-token' }) }));
  });

  it.each([
    [401, 'AUTH_REQUIRED'],
    [404, 'NOT_FOUND'],
    [409, 'STATE_CHANGED'],
    [422, 'VALIDATION_ERROR'],
  ])('throws a stable ApiError for HTTP %s', async (status, code) => {
    fetch.mockResolvedValue(response(status, { code, message: '可恢复错误', field_errors: { response_text: ['请填写'] } }));
    await expect(request('/resource')).rejects.toEqual(expect.objectContaining({ name: 'ApiError', status, code, fieldErrors: { responseText: ['请填写'] } }));
  });

  it('maps network and non-JSON failures without leaking response bodies', async () => {
    fetch.mockRejectedValueOnce(new Error('socket detail'));
    await expect(request('/posts')).rejects.toEqual(expect.objectContaining({ code: 'NETWORK_ERROR', retryable: true }));
    fetch.mockResolvedValueOnce(response(502, '<html>secret</html>', 'text/html'));
    await expect(request('/posts')).rejects.toBeInstanceOf(ApiError);
  });

  it('refreshes session state when the current agreement becomes required', async () => {
    const onAgreementRequired = jest.fn();
    configureHttp({ getToken: () => 'demo-token', onAgreementRequired });
    fetch.mockResolvedValue(response(428, { code: 'AGREEMENT_REQUIRED', message: '请先确认约定' }));
    await expect(request('/posts')).rejects.toEqual(expect.objectContaining({ status: 428, code: 'AGREEMENT_REQUIRED' }));
    expect(onAgreementRequired).toHaveBeenCalledTimes(1);
  });

  it('normalizes nested values without mutating scalars', () => {
    expect(normalizeDto({ outer_value: [{ inner_value: 1 }] })).toEqual({ outerValue: [{ innerValue: 1 }] });
  });

  it('single-flights refresh and retries concurrent 401 responses once', async () => {
    let token = 'expired-access';
    let refreshCalls = 0;
    configureHttp({
      getToken: () => token,
      refreshAccessToken: async () => {
        refreshCalls += 1;
        token = 'fresh-access';
        return token;
      },
      onUnauthorized: jest.fn(),
    });
    fetch
      .mockResolvedValueOnce(response(401, { code: 'UNAUTHENTICATED' }))
      .mockResolvedValueOnce(response(401, { code: 'UNAUTHENTICATED' }))
      .mockResolvedValue(response(200, { code: 0, data: { ok: true } }));

    await expect(Promise.all([request('/one'), request('/two')])).resolves.toEqual([{ ok: true }, { ok: true }]);
    expect(refreshCalls).toBe(1);
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('/two'), expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer fresh-access' }),
    }));
  });
});
