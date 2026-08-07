import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import DiscoverScreen, { greetingForHour } from '../DiscoverScreen';
import ChatScreen from '../ChatScreen';
import ComposeScreen from '../ComposeScreen';
import HistoryMessagesScreen from '../HistoryMessagesScreen';
import MessagesScreen from '../MessagesScreen';
import PostDetailScreen from '../PostDetailScreen';
import SafetyCenterScreen from '../SafetyCenterScreen';
import usePosts from '../../features/posts/usePosts';
import usePost from '../../features/posts/usePost';
import useMessagesOverview from '../../features/messages/useMessagesOverview';
import useBlocks from '../../features/safety/useBlocks';
import useConversation from '../../features/chat/useConversation';
import { useSession } from '../../session/SessionContext';
import { coinsApi, postsApi, safetyApi } from '../../services/api';
import { saveDraft } from '../../features/shared/draftStore';

jest.mock('../../features/posts/usePosts');
jest.mock('../../features/posts/usePost');
jest.mock('../../features/messages/useMessagesOverview');
jest.mock('../../features/safety/useBlocks');
jest.mock('../../features/chat/useConversation');
jest.mock('../../session/SessionContext', () => ({ useSession: jest.fn() }));
jest.mock('../../services/api', () => ({
  coinsApi: { summary: jest.fn() },
  postsApi: { open: jest.fn(), startConversation: jest.fn() },
  invitationsApi: { create: jest.fn(), transition: jest.fn() },
  safetyApi: { block: jest.fn(), blockTarget: jest.fn(), unblock: jest.fn() },
}));
jest.mock('../../features/shared/draftStore', () => ({
  composeDraftKey: jest.fn((userId) => `quiet-hollow.compose.${userId}`),
  invitationDraftKey: jest.fn(() => 'draft-key'),
  loadDraft: jest.fn(async () => null),
  saveDraft: jest.fn(async () => {}),
  clearDraft: jest.fn(async () => {}),
}));
jest.mock('../../features/shared/contentGuard', () => ({
  inspectContent: jest.fn((value) => ({ value, valid: Boolean(value.trim()), contactWarning: false, crisisWarning: false })),
  validateText: jest.fn(() => ''),
}));
jest.mock('../../components', () => {
  const React = require('react');
  const { Pressable, Text, TextInput, View } = require('react-native');
  return {
    AppHeader: ({ title, subtitle, action, onAction }) => <View><Text>{title}</Text>{subtitle ? <Text>{subtitle}</Text> : null}{action ? <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction}><Text>{action}</Text></Pressable> : null}</View>,
    AppText: ({ children }) => <Text>{children}</Text>,
    Button: ({ title, onPress, disabled }) => <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}><Text>{title}</Text></Pressable>,
    Card: ({ children, accessibilityLabel }) => <View accessibilityLabel={accessibilityLabel}>{children}</View>,
    Chip: ({ children, onPress }) => <Pressable onPress={onPress}><Text>{children}</Text></Pressable>,
    Notice: ({ children }) => <Text>{children}</Text>,
    Row: ({ children }) => <View>{children}</View>,
    Screen: ({ children }) => <View>{children}</View>,
    Section: ({ title, children }) => <View><Text>{title}</Text>{children}</View>,
    StatePanel: ({ title }) => <Text>{title}</Text>,
    TextField: ({ label, action, ...props }) => <>{action}<TextInput accessibilityLabel={label} {...props} /></>,
    ChatComposer: ({ value, onChangeText, onSend }) => <><TextInput accessibilityLabel="发消息" value={value} onChangeText={onChangeText} /><Pressable accessibilityRole="button" accessibilityLabel="发送" onPress={onSend}><Text>发送</Text></Pressable></>,
    UserAvatar: () => <View accessibilityLabel="用户头像" />,
  };
});

const idleQuery = (data) => ({
  data,
  loading: false,
  refreshing: false,
  error: null,
  refresh: jest.fn(async () => data),
  reload: jest.fn(async () => data),
});

describe('redesigned interaction closures', () => {
  afterEach(async () => { await cleanup(); });

  it('uses a greeting that matches the local hour', () => {
    expect(greetingForHour(8)).toBe('早上好');
    expect(greetingForHour(12)).toBe('中午好');
    expect(greetingForHour(15)).toBe('下午好');
    expect(greetingForHour(20)).toBe('晚上好');
    expect(greetingForHour(2)).toBe('夜深了');
  });

  it('uses a calm draft sheet and saves explicitly before leaving compose', async () => {
    useSession.mockReturnValue({ user:{ id:'1' } });
    coinsApi.summary.mockResolvedValue({ publishBalance:3 });
    saveDraft.mockClear();
    let beforeRemove;
    const navigation = {
      addListener:jest.fn((_name, listener) => { beforeRemove = listener; return jest.fn(); }),
      dispatch:jest.fn(),
      navigate:jest.fn(),
    };
    const view = await render(<ComposeScreen navigation={navigation} />);
    await waitFor(() => expect(view.getByLabelText('你的心事')).toBeTruthy());
    fireEvent.changeText(view.getByLabelText('你的心事'), '我想把这段话留到下次继续写');
    await waitFor(() => expect(navigation.addListener.mock.calls.length).toBeGreaterThanOrEqual(2));
    const action = { type:'GO_BACK' };
    const preventDefault = jest.fn();

    await act(async () => { beforeRemove({ preventDefault, data:{ action } }); });
    expect(preventDefault).toHaveBeenCalled();
    await waitFor(() => expect(view.getByText('先把这段话留在这里？')).toBeTruthy());
    expect(view.getByText('保存后，下次回来可以接着写。')).toBeTruthy();

    await act(async () => { fireEvent.press(view.getByRole('button', { name:'保存草稿并退出' })); });
    expect(saveDraft).toHaveBeenCalledWith('quiet-hollow.compose.1', expect.objectContaining({ text:'我想把这段话留到下次继续写' }));
    expect(navigation.dispatch).toHaveBeenCalledWith(action);
  });

  it('lets the user swap an unseen blind treehole', async () => {
    const query = idleQuery({ items: [{ id:'1', remaining:1 }], nextCursor: null });
    query.refresh.mockResolvedValue({ items:[{ id:'2', remaining:1 }], nextCursor:null });
    usePosts.mockReturnValue(query);
    coinsApi.summary.mockResolvedValue({ balance: 3 });
    const view = await render(<DiscoverScreen navigation={{ navigate: jest.fn() }} />);

    await waitFor(() => expect(view.getByRole('button', { name:'换一个树洞' })).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name:'换一个树洞' })); });
    expect(query.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(view.getByText('换好了')).toBeTruthy());
  });

  it('drops an opened blind treehole instead of restoring the stale card', async () => {
    const query = idleQuery({ items: [{ id:'11', remaining:1 }], nextCursor:null });
    usePosts.mockReturnValue(query);
    coinsApi.summary.mockResolvedValue({ receiveBalance:2, publishBalance:3 });
    postsApi.open.mockResolvedValue({ id:'11' });
    const navigation = { navigate:jest.fn() };
    const view = await render(<DiscoverScreen navigation={navigation} />);

    await waitFor(() => expect(view.getByLabelText('收取币 2 枚，投递币 3 枚')).toBeTruthy());
    await waitFor(() => expect(view.getByRole('button', { name:'打开这个树洞' })).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name:'打开这个树洞' })); });

    expect(postsApi.open).toHaveBeenCalledWith('11');
    expect(navigation.navigate).toHaveBeenCalledWith('PostDetail', { postId:'11' });
    await waitFor(() => expect(view.queryByRole('button', { name:'打开这个树洞' })).toBeNull());
  });

  it('prompts immediately when there are no receive coins', async () => {
    postsApi.open.mockClear();
    usePosts.mockReturnValue(idleQuery({ items:[{ id:'12', remaining:1 }], nextCursor:null }));
    coinsApi.summary.mockResolvedValue({ receiveBalance:0, publishBalance:3 });
    const view = await render(<DiscoverScreen navigation={{ navigate:jest.fn() }} />);

    await waitFor(() => expect(view.getByLabelText('收取币 0 枚，投递币 3 枚')).toBeTruthy());
    await waitFor(() => expect(view.getByRole('button', { name:'打开这个树洞' })).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name:'打开这个树洞' })); });

    expect(postsApi.open).not.toHaveBeenCalled();
    await waitFor(() => expect(view.getByText('收取币不足，暂时不能打开新的树洞。')).toBeTruthy());
  });

  it('blocks a PostDetail author through a purpose-limited post target', async () => {
    useSession.mockReturnValue({ user: { id: '1' } });
    usePost.mockReturnValue({ ...idleQuery(null), data: { id: '9', authorId: '42', text: '需要有人听一听', remaining: 1, createdAt: new Date().toISOString() } });
    safetyApi.blockTarget.mockResolvedValue({ active: true });
    const view = await render(<PostDetailScreen route={{ params: { postId: '9' } }} navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);

    await act(async () => { fireEvent.press(view.getByRole('button', { name: '安全' })); });
    await waitFor(() => expect(view.getByRole('button', { name: '屏蔽这位用户' })).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '屏蔽这位用户' })); });
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '确认屏蔽' })); });

    expect(safetyApi.blockTarget).toHaveBeenCalledWith('post', '9');
    await waitFor(() => expect(view.getByText('已屏蔽这位用户。之后不会再向你展示对方的新内容。')).toBeTruthy());
  });

  it('moves read-only conversations out of Messages and into history', async () => {
    useSession.mockReturnValue({ user: { id: '1' } });
    useMessagesOverview.mockReturnValue({
      invitations: idleQuery({ items: [], nextCursor: null }),
      conversations: idleQuery({ items: [{ id: '7', readOnly: true, nickname: '匿名旅人', postSummary: '一条树洞', lastMessage: '' }], nextCursor: null }),
    });
    const messages = await render(<MessagesScreen navigation={{ navigate: jest.fn() }} />);
    await waitFor(() => expect(messages.getByText('还没有消息')).toBeTruthy());
    await cleanup();
    const history = await render(<HistoryMessagesScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
    await waitFor(() => expect(history.getByText('匿名旅人')).toBeTruthy());
  });

  it('does not expose the legacy invitation approval flow in Messages', async () => {
    useSession.mockReturnValue({ user: { id: '1' } });
    useMessagesOverview.mockReturnValue({
      invitations: idleQuery({ items: [{ id: '8', status: 'pending', role: 'author', inviterId: '2', postAuthorId: '1', firstMessage: '我愿意听' }], nextCursor: null }),
      conversations: idleQuery({ items: [], nextCursor: null }),
    });
    const navigation = { navigate: jest.fn() };
    const view = await render(<MessagesScreen navigation={navigation} />);
    await waitFor(() => expect(view.getByText('还没有消息')).toBeTruthy());
    expect(view.queryByText('新的倾听邀请')).toBeNull();
  });

  it('makes the Chat header safety action open a working action card', async () => {
    useSession.mockReturnValue({ user: { id: '1' } });
    useConversation.mockReturnValue({
      conversation: { id: '7', otherUserId: '2', readOnly: false },
      messages: [],
      loading: false,
      error: null,
      nextCursor: null,
      reload: jest.fn(async () => {}),
      loadOlder: jest.fn(),
      send: jest.fn(),
    });
    safetyApi.blockTarget.mockResolvedValue({ active: true });
    const view = await render(<ChatScreen route={{ params: { conversationId: '7' } }} navigation={{ navigate: jest.fn() }} />);

    await act(async () => { fireEvent.press(view.getByRole('button', { name: '安全' })); });
    await waitFor(() => expect(view.getByRole('button', { name: '举报这段会话' })).toBeTruthy());
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '屏蔽并结束互动' })); });
    await act(async () => { fireEvent.press(view.getByRole('button', { name: '确认屏蔽并结束' })); });

    expect(safetyApi.blockTarget).toHaveBeenCalledWith('conversation', '7');
  });

  it('renders chat messages top-to-bottom while keeping the list ready to reveal the latest item', async () => {
    useSession.mockReturnValue({ user:{ id:'1' } });
    useConversation.mockReturnValue({
      conversation:{ id:'7', otherUserId:'2', readOnly:false },
      messages:[
        { id:'1', senderId:'2', text:'第一条', createdAt:'2026-08-07T08:00:00.000Z' },
        { id:'2', senderId:'1', text:'最新一条', createdAt:'2026-08-07T08:01:00.000Z' },
      ],
      loading:false,
      error:null,
      nextCursor:null,
      reload:jest.fn(),
      loadOlder:jest.fn(),
      send:jest.fn(),
    });
    const view = await render(<ChatScreen route={{ params:{ conversationId:'7' } }} navigation={{ navigate:jest.fn(), goBack:jest.fn() }} />);
    const renderedMessages = view.getAllByText(/第一条|最新一条/);
    expect(renderedMessages.map((node) => node.props.children)).toEqual(['第一条', '最新一条']);
  });

  it('reads agreement versions from session authority', async () => {
    useSession.mockReturnValue({ acceptedAgreementVersion: 'v2', requiredAgreementVersion: 'v3' });
    useBlocks.mockReturnValue(idleQuery({ items: [], nextCursor: null }));
    const view = await render(<SafetyCenterScreen />);
    await waitFor(() => expect(view.getByText(/已接受版本：v2.*当前版本：v3/)).toBeTruthy());
  });
});
