import { mergeMessages } from '../useConversation';

describe('mergeMessages', () => {
  it('keeps previously loaded history when a polling page arrives', () => {
    const history = [
      { id: '1', text: '更早', createdAt: '2026-08-05T00:00:00.000Z' },
      { id: '2', text: '较新', createdAt: '2026-08-05T00:01:00.000Z' },
    ];
    const latestPage = [
      { id: '2', text: '较新', createdAt: '2026-08-05T00:01:00.000Z' },
      { id: '3', text: '最新', createdAt: '2026-08-05T00:02:00.000Z' },
    ];

    expect(mergeMessages(history, latestPage).map((item) => item.id)).toEqual(['1', '2', '3']);
  });
});
