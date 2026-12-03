import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Github,
  Linkedin,
  Send,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  Avatar,
  Button,
  ErrorState,
  LoadingState,
  Modal,
  Toast,
} from '../components/index.js';
import { ChatBubble } from '../components/ChatBubble.jsx';
import { ReportBlockModal } from '../components/ReportBlockModal.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { useSocket } from '../hooks/useSocket.js';
import chatService from '../services/chat.service.js';
import teamService from '../services/team.service.js';

export function Chat() {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    connected,
    messagesByMatch,
    typingByMatch,
    setMatchMessages,
    prependMatchMessages,
    sendMessage,
    emitTyping,
    emitRead,
  } = useSocket();

  const [matchInfo, setMatchInfo] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');

  const [isSafetyOpen, setIsSafetyOpen] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [myTeams, setMyTeams] = useState([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [toast, setToast] = useState({ message: '', type: 'info' });

  const bottomRef = useRef(null);
  const typingThrottleRef = useRef(0);

  const messages = messagesByMatch[matchId] || [];
  const isTyping = Boolean(typingByMatch[matchId]);
  const currentUserId = user?._id || user?.id;

  const loadInitialMessages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await chatService.getMatchMessages(matchId);
      setMatchMessages(matchId, result.messages || []);
      setNextCursor(result.nextCursor ?? null);
      if (result.match) setMatchInfo(result.match);

      const msgs = result.messages || [];
      if (msgs.length > 0) {
        const last = msgs[msgs.length - 1];
        emitRead(matchId, last._id || last.id);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load chat history.');
    } finally {
      setLoading(false);
    }
  }, [matchId, setMatchMessages, emitRead]);

  useEffect(() => {
    loadInitialMessages();
  }, [loadInitialMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isTyping]);

  const handleLoadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await chatService.getMatchMessages(matchId, {
        cursor: nextCursor,
      });
      prependMatchMessages(matchId, result.messages || []);
      setNextCursor(result.nextCursor ?? null);
    } catch (err) {
      setToast({
        message: err?.message || 'Could not load older messages.',
        type: 'error',
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleInputChange = (e) => {
    setText(e.target.value);
    const now = Date.now();
    if (now - typingThrottleRef.current > 1500) {
      typingThrottleRef.current = now;
      emitTyping(matchId);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    sendMessage(matchId, trimmed);
    setText('');
  };

  const openInviteModal = async () => {
    setIsInviteOpen(true);
    try {
      const teams = await teamService.getMyTeams();
      setMyTeams(teams);
    } catch (err) {
      setToast({
        message: err?.message || 'Could not load your teams.',
        type: 'error',
      });
    }
  };

  const otherUser = matchInfo?.otherUser || matchInfo?.user || {};
  const otherLinks = otherUser?.links || {};

  const handleInviteToTeam = async (teamId) => {
    setInviteBusy(true);
    try {
      await teamService.inviteToTeam(teamId, {
        userId: otherUser?._id || otherUser?.id,
      });
      setToast({ message: 'Team invite sent!', type: 'success' });
      setIsInviteOpen(false);
    } catch (err) {
      setToast({
        message: err?.message || 'Unable to send team invite.',
        type: 'error',
      });
    } finally {
      setInviteBusy(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-9rem)] max-w-3xl flex-col px-3 py-3 sm:px-4 sm:py-4 md:h-[calc(100vh-5rem)]">
      {/* Quick-Peek Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to="/matches"
            aria-label="Back to matches"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Avatar
            src={otherUser?.photoUrl}
            name={otherUser?.name || 'Match'}
            size="sm"
          />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-slate-900">
              {otherUser?.name || 'Matched Builder'}
            </h1>
            <p className="text-[11px] text-slate-500">
              {connected ? 'Real-time connected' : 'Offline mode'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {otherLinks.github && (
            <a
              href={otherLinks.github}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub profile"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <Github className="h-4 w-4" />
            </a>
          )}
          {otherLinks.linkedin && (
            <a
              href={otherLinks.linkedin}
              target="_blank"
              rel="noreferrer"
              aria-label="LinkedIn profile"
              className="rounded-lg border border-slate-200 p-2 text-[#4F46E5] hover:bg-slate-50"
            >
              <Linkedin className="h-4 w-4" />
            </a>
          )}
          <Button variant="outline" size="sm" onClick={openInviteModal}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Invite</span>
          </Button>
          <button
            type="button"
            onClick={() => setIsSafetyOpen(true)}
            aria-label="Report or block user"
            className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
          >
            <ShieldAlert className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-[#FAFAFB] p-4">
        {loading ? (
          <LoadingState variant="skeleton" count={3} message="Loading chat..." />
        ) : error ? (
          <ErrorState
            title="Chat unavailable"
            message={error}
            onRetry={loadInitialMessages}
          />
        ) : (
          <div className="space-y-3">
            {nextCursor && (
              <div className="text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  isLoading={loadingOlder}
                  onClick={handleLoadOlder}
                >
                  Load older messages
                </Button>
              </div>
            )}

            {messages.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No messages yet — say hi and pitch your hackathon idea!
              </p>
            ) : (
              messages.map((msg, idx) => (
                <ChatBubble
                  key={msg._id || msg.id || msg.clientId || idx}
                  message={msg}
                  isMine={
                    Boolean(currentUserId) && msg.senderId === currentUserId
                  }
                />
              ))
            )}

            {isTyping && (
              <div className="flex items-center gap-1 px-2 py-1 text-xs text-slate-500">
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.15s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.3s]" />
                <span className="ml-1">typing...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} className="mt-3 flex gap-2">
        <input
          type="text"
          value={text}
          onChange={handleInputChange}
          placeholder="Write a message..."
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none"
        />
        <Button type="submit" size="md" disabled={!text.trim()}>
          <Send className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </form>

      {/* Invite to Team Modal */}
      <Modal
        isOpen={isInviteOpen}
        onClose={() => setIsInviteOpen(false)}
        title="Invite to Your Team"
      >
        {myTeams.length === 0 ? (
          <p className="text-sm text-slate-500">
            You don&apos;t have any teams yet. Create a team first from the Teams
            tab.
          </p>
        ) : (
          <div className="space-y-2">
            {myTeams.map((team) => {
              const id = team._id || team.id;
              return (
                <div
                  key={id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {team.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {team.members?.length ?? 1}/{team.maxSize ?? 4} members
                    </p>
                  </div>
                  <Button
                    size="sm"
                    isLoading={inviteBusy}
                    onClick={() => handleInviteToTeam(id)}
                  >
                    Invite
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ReportBlockModal
        isOpen={isSafetyOpen}
        onClose={() => setIsSafetyOpen(false)}
        targetUser={otherUser}
        matchId={matchId}
        onSuccess={(msg) => setToast({ message: msg, type: 'info' })}
        onBlocked={() => navigate('/matches')}
      />

      <Toast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'info' })}
      />
    </div>
  );
}

export default Chat;
