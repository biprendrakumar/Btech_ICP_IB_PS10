import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../hooks/useAuth.js';
import { SOCKET_URL } from '../utils/constants.js';
import { Toast } from '../components/Toast.jsx';

export const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { token, user, isAuthenticated } = useAuth();
  const socketRef = useRef(null);
  const typingTimersRef = useRef({});

  const [connected, setConnected] = useState(false);
  const [messagesByMatch, setMessagesByMatch] = useState({});
  const [typingByMatch, setTypingByMatch] = useState({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [latestMatchEvent, setLatestMatchEvent] = useState(null);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const appendOrDedupeMessage = useCallback((matchId, incoming) => {
    if (!matchId || !incoming) return;
    setMessagesByMatch((prev) => {
      const existing = prev[matchId] || [];
      const incomingId = incoming._id || incoming.id;
      const incomingClientId = incoming.clientId;

      const idx = existing.findIndex(
        (m) =>
          (incomingClientId && m.clientId === incomingClientId) ||
          (incomingId && (m._id === incomingId || m.id === incomingId))
      );

      if (idx !== -1) {
        const next = [...existing];
        next[idx] = { ...next[idx], ...incoming, pending: false };
        return { ...prev, [matchId]: next };
      }

      return { ...prev, [matchId]: [...existing, incoming] };
    });
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
      return;
    }

    const socket = io(SOCKET_URL, {
      auth: { token },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', () => {
      // Graceful fallback when socket server is offline
      setConnected(false);
    });

    socket.on('match:new', (payload) => {
      setLatestMatchEvent(payload);
      setUnreadCount((c) => c + 1);
      setToast({
        message: `New match with ${payload?.user?.name || 'a builder'}!`,
        type: 'success',
      });
    });

    socket.on('chat:message', (payload) => {
      const matchId = payload?.matchId;
      const message = payload?.message || payload;
      appendOrDedupeMessage(matchId, message);
      if (
        message?.senderId !== (user?._id || user?.id) &&
        window.location.pathname !== `/chat/${matchId}`
      ) {
        setUnreadCount((c) => c + 1);
      }
    });

    socket.on('chat:typing', ({ matchId }) => {
      if (!matchId) return;
      setTypingByMatch((prev) => ({ ...prev, [matchId]: true }));
      if (typingTimersRef.current[matchId]) {
        clearTimeout(typingTimersRef.current[matchId]);
      }
      typingTimersRef.current[matchId] = setTimeout(() => {
        setTypingByMatch((prev) => ({ ...prev, [matchId]: false }));
      }, 3000);
    });

    socket.on('chat:read', ({ matchId, upToMessageId }) => {
      if (!matchId) return;
      setMessagesByMatch((prev) => {
        const list = prev[matchId];
        if (!list) return prev;
        let reached = !upToMessageId;
        const updated = list.map((msg) => {
          const id = msg._id || msg.id;
          if (!upToMessageId || id === upToMessageId) {
            reached = true;
            return { ...msg, read: true };
          }
          return reached ? msg : { ...msg, read: true };
        });
        return { ...prev, [matchId]: updated };
      });
    });

    socket.on('team:invite', (payload) => {
      setUnreadCount((c) => c + 1);
      setToast({
        message: payload?.message || 'You received a new team invite!',
        type: 'info',
      });
    });

    socket.on('team:updated', (payload) => {
      setToast({
        message: payload?.message || 'Your team was updated.',
        type: 'info',
      });
    });

    socket.on('notify', (payload) => {
      setUnreadCount((c) => c + 1);
      setToast({
        message: payload?.message || 'New notification',
        type: payload?.type || 'info',
      });
    });

    return () => {
      Object.values(typingTimersRef.current).forEach(clearTimeout);
      typingTimersRef.current = {};
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [isAuthenticated, token, user, appendOrDedupeMessage]);

  const setMatchMessages = useCallback((matchId, messages) => {
    setMessagesByMatch((prev) => ({ ...prev, [matchId]: messages }));
  }, []);

  const prependMatchMessages = useCallback((matchId, olderMessages) => {
    setMessagesByMatch((prev) => {
      const existing = prev[matchId] || [];
      const seen = new Set(existing.map((m) => m._id || m.id || m.clientId));
      const uniqueOlder = olderMessages.filter(
        (m) => !seen.has(m._id || m.id || m.clientId)
      );
      return { ...prev, [matchId]: [...uniqueOlder, ...existing] };
    });
  }, []);

  const sendMessage = useCallback(
    (matchId, text) => {
      const clientId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const optimistic = {
        clientId,
        matchId,
        text,
        senderId: user?._id || user?.id,
        createdAt: new Date().toISOString(),
        pending: true,
        read: false,
      };

      appendOrDedupeMessage(matchId, optimistic);
      socketRef.current?.emit('chat:message', { matchId, text, clientId });
      return optimistic;
    },
    [user, appendOrDedupeMessage]
  );

  const emitTyping = useCallback((matchId) => {
    socketRef.current?.emit('chat:typing', { matchId });
  }, []);

  const emitRead = useCallback((matchId, upToMessageId) => {
    if (!matchId) return;
    socketRef.current?.emit('chat:read', { matchId, upToMessageId });
  }, []);

  const value = useMemo(
    () => ({
      connected,
      messagesByMatch,
      typingByMatch,
      unreadCount,
      latestMatchEvent,
      clearLatestMatchEvent: () => setLatestMatchEvent(null),
      clearUnreadCount: () => setUnreadCount(0),
      setMatchMessages,
      prependMatchMessages,
      sendMessage,
      emitTyping,
      emitRead,
    }),
    [
      connected,
      messagesByMatch,
      typingByMatch,
      unreadCount,
      latestMatchEvent,
      setMatchMessages,
      prependMatchMessages,
      sendMessage,
      emitTyping,
      emitRead,
    ]
  );

  return (
    <SocketContext.Provider value={value}>
      {children}
      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </SocketContext.Provider>
  );
}
