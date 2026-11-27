'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { acquireChatSocket } from '@/services/chatSocket';
import { getChatMessages } from '@/services/chat';
import type { ChatAcknowledgement, ChatMessage } from '@/types/chat';

type ChatRole = 'customer' | 'delivery';
type ChatEventSocket = ReturnType<typeof acquireChatSocket>['socket'];

function sortMessages(messages: ChatMessage[]) {
  return [...messages].sort((left, right) => {
    const timeDifference = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    return timeDifference || left.id.localeCompare(right.id);
  });
}

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]) {
  const byClientId = new Map<string, ChatMessage>();
  for (const message of [...existing, ...incoming]) {
    byClientId.set(message.clientMessageId || message.id, message);
  }
  return sortMessages([...byClientId.values()]);
}

function emitReceipt(socket: ChatEventSocket, eventName: 'message:delivered' | 'message:read', orderId: string, role: ChatRole, messages: ChatMessage[]) {
  const messageIds = messages
    .filter((message) => message.senderRole !== role)
    .filter((message) => eventName === 'message:delivered' ? !message.deliveredAt : !message.readAt)
    .map((message) => message.id)
    .filter((id) => /^[a-f\d]{24}$/i.test(id))
    .slice(0, 50);
  if (messageIds.length) socket.emit(eventName, { orderId, messageIds });
}

export default function ChatPanel({
  orderId,
  role,
  participantName,
  closed,
  onMessagesRead
}: {
  orderId: string;
  role: ChatRole;
  participantName: string;
  closed: boolean;
  onMessagesRead: (messages: ChatMessage[]) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [olderLoading, setOlderLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [chatOpen, setChatOpen] = useState(!closed);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const socketRef = useRef<ChatEventSocket | null>(null);
  const activeRef = useRef(true);

  const loadHistory = useCallback(async (before?: string) => {
    const page = await getChatMessages(orderId, before);
    if (!activeRef.current) return page;
    setMessages((current) => mergeMessages(current, page.messages));
    setChatOpen(page.chatOpen && !closed);
    setHasMore(page.pagination.hasMore);
    setCursor(page.pagination.nextCursor);
    const received = page.messages.filter((message) => message.senderRole !== role);
    const socket = socketRef.current;
    if (socket?.connected && received.length) {
      emitReceipt(socket, 'message:delivered', orderId, role, received);
      if (!document.hidden) {
        emitReceipt(socket, 'message:read', orderId, role, received);
        onMessagesRead(received);
      }
    }
    return page;
  }, [closed, onMessagesRead, orderId, role]);

  useEffect(() => {
    activeRef.current = true;
    let joined = false;
    let joinPending = false;
    let historyLoaded = false;
    let historyPromise: Promise<void> | null = null;
    const lease = acquireChatSocket();
    const socket = lease.socket;
    socketRef.current = socket;

    const loadCurrentHistory = () => {
      if (historyPromise) return historyPromise;
      setLoading(true);
      setError('');
      historyPromise = loadHistory().then(() => {
        historyLoaded = true;
      }).catch((loadError: unknown) => {
        if (activeRef.current) setError(loadError instanceof Error ? loadError.message : 'Unable to load messages.');
      }).finally(() => {
        if (activeRef.current) setLoading(false);
        historyPromise = null;
      });
      return historyPromise;
    };

    const joinConversation = () => {
      if (joinPending) return;
      joinPending = true;
      socket.timeout(8000).emit(
        'chat:join',
        { orderId },
        (timeoutError: Error | null, result?: ChatAcknowledgement<{ chatOpen: boolean }>) => {
          joinPending = false;
          if (!activeRef.current) return;
          if (timeoutError || !result?.ok) {
            setConnected(false);
            setError(result?.message || 'Unable to join this conversation.');
            return;
          }
          joined = true;
          setConnected(true);
          setChatOpen(result.chatOpen && !closed);
          if (historyPromise) {
            if (!historyLoaded) void historyPromise.then(() => loadCurrentHistory());
          } else {
            void loadCurrentHistory();
          }
        }
      );
    };
    const onConnect = () => {
      setConnected(false);
      setError('');
      joinConversation();
    };
    const onDisconnect = () => {
      joined = false;
      joinPending = false;
      setConnected(false);
    };
    const onConnectError = (connectionError: Error & { data?: { code?: string } }) => {
      setConnected(false);
      setError(connectionError.data?.code === 'AUTH_REQUIRED'
        ? 'Your session has expired. Sign in again to use chat.'
        : connectionError.data?.code === 'ROLE_FORBIDDEN'
          ? 'Chat is not available for this account.'
          : 'Chat connection unavailable. Please try again.');
      if (['AUTH_REQUIRED', 'ROLE_FORBIDDEN'].includes(connectionError.data?.code || '')) {
        socket.disconnect();
      }
    };
    const onNewMessage = (message: ChatMessage) => {
      if (message.orderId !== orderId) return;
      setMessages((current) => mergeMessages(current, [message]));
      if (message.senderRole !== role) {
        emitReceipt(socket, 'message:delivered', orderId, role, [message]);
        if (!document.hidden) {
          emitReceipt(socket, 'message:read', orderId, role, [message]);
          onMessagesRead([message]);
        }
      }
    };
    const onMessageStatus = (status: {
      orderId: string;
      messageIds: string[];
      deliveredAt?: string;
      readAt?: string;
    }) => {
      if (status.orderId !== orderId) return;
      const idSet = new Set(status.messageIds);
      setMessages((current) => current.map((message) => idSet.has(message.id)
        ? {
          ...message,
          ...(status.deliveredAt ? { deliveredAt: status.deliveredAt } : {}),
          ...(status.readAt ? { readAt: status.readAt } : {})
        }
        : message));
    };
    const onChatError = (chatError: { code?: string; message?: string }) => {
      setError(chatError.message || 'Chat action could not be completed.');
      if (chatError.code === 'CHAT_CLOSED') setChatOpen(false);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('message:new', onNewMessage);
    socket.on('message:status', onMessageStatus);
    socket.on('chat:error', onChatError);
    if (socket.connected) onConnect();
    else {
      void loadCurrentHistory();
      if (!socket.active) socket.connect();
    }

    return () => {
      activeRef.current = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('message:new', onNewMessage);
      socket.off('message:status', onMessageStatus);
      socket.off('chat:error', onChatError);
      if (joined && socket.connected) socket.emit('chat:leave', { orderId });
      socketRef.current = null;
      lease.release();
    };
  }, [closed, loadHistory, onMessagesRead, orderId, role]);

  async function loadOlder() {
    if (!hasMore || !cursor || olderLoading) return;
    setOlderLoading(true);
    setError('');
    try {
      await loadHistory(cursor);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load older messages.');
    } finally {
      setOlderLoading(false);
    }
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    const socket = socketRef.current;
    if (!text || text.length > 1000 || !socket?.connected || !chatOpen || sending) return;

    const clientMessageId = crypto.randomUUID();
    const optimistic: ChatMessage = {
      id: clientMessageId,
      orderId,
      senderRole: role,
      clientMessageId,
      text,
      createdAt: new Date().toISOString(),
      deliveredAt: null,
      readAt: null
    };
    setMessages((current) => mergeMessages(current, [optimistic]));
    setDraft('');
    setSending(true);
    setError('');
    socket.timeout(10000).emit(
      'message:send',
      { orderId, text, clientMessageId },
      (timeoutError: Error | null, result?: ChatAcknowledgement<{ message: ChatMessage }>) => {
        setSending(false);
        if (timeoutError || !result?.ok || !result.message) {
          setMessages((current) => current.filter((message) => message.clientMessageId !== clientMessageId));
          setDraft(text);
          setError(result?.message || 'Message was not sent. Check your connection and try again.');
          if (result?.code === 'CHAT_CLOSED') setChatOpen(false);
          return;
        }
        setMessages((current) => mergeMessages(current, [result.message]));
      }
    );
  }

  const canSend = connected && chatOpen && !closed && !sending;

  return (
    <div className="chat-panel" id={`chat-panel-${orderId}`} aria-label={`Conversation with ${participantName}`}>
      <header className="chat-panel-header">
        <div><b>{participantName || 'Order participant'}</b><span>{connected ? 'Connected' : 'Reconnecting…'}</span></div>
        <span className={`chat-connection-dot${connected ? ' is-connected' : ''}`} aria-hidden="true" />
      </header>
      <div className="chat-panel-messages" aria-live="polite" aria-relevant="additions text">
        {hasMore && <button className="chat-load-older" type="button" disabled={olderLoading} onClick={() => void loadOlder()}>{olderLoading ? 'Loading…' : 'Load older messages'}</button>}
        {loading ? <p className="chat-message-state">Loading conversation…</p> : messages.length ? messages.map((message) => {
          const ownMessage = message.senderRole === role;
          return (
            <article key={message.clientMessageId || message.id} className={`chat-message${ownMessage ? ' is-own' : ''}`}>
              <p>{message.text}</p>
              <footer>
                <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                {ownMessage && <span>{message.readAt ? 'Read' : message.deliveredAt ? 'Delivered' : 'Sent'}</span>}
              </footer>
            </article>
          );
        }) : <p className="chat-message-state">No messages yet. Send a note to start the conversation.</p>}
      </div>
      {error && <p className="chat-error" role="alert">{error}</p>}
      {chatOpen && !closed ? (
        <form className="chat-composer" onSubmit={sendMessage}>
          <label className="visually-hidden" htmlFor={`chat-input-${orderId}`}>Message</label>
          <textarea
            id={`chat-input-${orderId}`}
            value={draft}
            maxLength={1000}
            rows={2}
            placeholder="Write a message…"
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={!canSend || !draft.trim()}>{sending ? 'Sending…' : 'Send'}</button>
        </form>
      ) : <p className="chat-closed-note">Messaging is closed for this order. You can still view previous messages.</p>}
    </div>
  );
}
