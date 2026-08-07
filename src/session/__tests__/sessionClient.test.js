import { createSessionClient } from '../sessionClient';

test('uses the approved OTP, registration and refresh contracts', async () => {
  const transport = jest.fn().mockResolvedValue({});
  const client = createSessionClient({ transport, createKey: () => 'request-key' });

  await client.requestLoginCode({ phone: '13800000001', installationId: 'install-1' });
  expect(transport).toHaveBeenLastCalledWith(expect.objectContaining({ path: '/auth/otp/request', body: { phone: '13800000001', installation_id: 'install-1' } }));

  await client.verifyOtp({ phone: '13800000001', code: '123456', installationId: 'install-1' });
  expect(transport).toHaveBeenLastCalledWith(expect.objectContaining({ path: '/auth/otp/verify', body: { phone: '13800000001', code: '123456', installation_id: 'install-1' } }));

  await client.completeRegistration({
    registrationTicket: 'ticket', installationId: 'install-1', age18: true,
    userAgreementVersion: 'v1', privacyPolicyVersion: 'v1', communityGuidelinesVersion: 'v1',
  });
  expect(transport).toHaveBeenLastCalledWith(expect.objectContaining({
    path: '/auth/register/complete', headers: { 'Idempotency-Key': 'request-key' },
    body: expect.objectContaining({ registration_ticket: 'ticket', age_18: true }),
  }));

  await client.refresh('refresh-token', { refreshRequestId: 'refresh-id' });
  expect(transport).toHaveBeenLastCalledWith(expect.objectContaining({
    path: '/auth/refresh', body: { refresh_token: 'refresh-token', refresh_request_id: 'refresh-id' },
  }));
});
