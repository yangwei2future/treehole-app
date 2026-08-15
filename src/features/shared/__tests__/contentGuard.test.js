import { inspectContent, validateText } from '../contentGuard';

describe('content guard client guidance', () => {
  it('warns without deleting contact-like or crisis content', () => {
    const result = inspectContent('可以加微信吗，我最近不想活了');
    expect(result.value).toContain('微信');
    expect(result.contactWarning).toBe(true);
    expect(result.crisisWarning).toBe(true);
  });

  it('validates normalized length boundaries', () => {
    expect(validateText('   ')).toBe('请至少写 1 个字。');
    expect(validateText('一'.repeat(201))).toBe('最多可以写 200 个字。');
    expect(validateText('愿意听你说')).toBe('');
  });
});
