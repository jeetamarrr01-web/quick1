'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getChatUnreadCounts } from '@/services/chat';
import type { ChatMessage } from '@/types/chat';

const ChatPanel = dynamic(() => import('@/components/chat/ChatPanel'), {
  ssr: false,
  loading: () => <div className="chat-panel-loading" role="status">Opening conversation…</div>
});

type ChatRole = 'customer' | 'delivery';

export function ChatLauncher({
  orderId,
  role,
  participantName,
  closed = false,
  enabled = true
}: {
  orderId: string;
  role: ChatRole;
  participantName: string;
  closed?: boolean;
  enabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [unreadError, setUnreadError] = useState(false);
  const messagesReadRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    messagesReadRef.current = false;
    getChatUnreadCounts().then((result) => {
      if (active && !messagesReadRef.current) setUnread(result.orders[orderId] || 0);
    }).catch(() => {
      if (active) setUnreadError(true);
    });
    return () => { active = false; };
  }, [enabled, orderId]);

  const handleMessagesRead = useCallback((messages: ChatMessage[]) => {
    const readCount = messages.filter((message) => message.senderRole !== role && !message.readAt).length;
    if (readCount) {
      messagesReadRef.current = true;
      setUnread((count) => Math.max(0, count - readCount));
    }
  }, [role]);

  if (!enabled) return null;

  return (
    <section className="chat-launcher">
      <div className="chat-launcher-heading">
        <div>
          <h3>Message {role === 'customer' ? 'your delivery partner' : 'the customer'}</h3>
          <p>Order-specific conversation with {participantName || 'the other participant'}.</p>
        </div>
        <button
          type="button"
          className="chat-open-button"
          aria-expanded={open}
          aria-controls={`chat-panel-${orderId}`}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Close chat' : 'Open chat'}
          {!open && unread > 0 && <span className="chat-unread-pill" aria-label={`${unread} unread messages`}>{unread}</span>}
        </button>
      </div>
      {unreadError && <p className="chat-unread-error" role="status">Unread count is temporarily unavailable.</p>}
      {open && (
        <ChatPanel
          orderId={orderId}
          role={role}
          participantName={participantName}
          closed={closed}
          onMessagesRead={handleMessagesRead}
        />
      )}
    </section>
  );
}
