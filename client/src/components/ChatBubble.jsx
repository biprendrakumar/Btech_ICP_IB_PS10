import { Check, CheckCheck } from 'lucide-react';

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatBubble({ message, isMine }) {
  const time = formatTime(message.createdAt || message.timestamp);

  return (
    <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[72%] ${
          isMine
            ? 'rounded-br-sm bg-[#4F46E5] text-white'
            : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'
        }`}
      >
        <p className="break-words whitespace-pre-wrap">{message.text}</p>
        <div
          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
            isMine ? 'text-indigo-100' : 'text-slate-400'
          }`}
        >
          {time && <span>{time}</span>}
          {isMine &&
            (message.read ? (
              <CheckCheck className="h-3.5 w-3.5 text-[#22C55E]" aria-label="Read" />
            ) : (
              <Check
                className={`h-3.5 w-3.5 ${message.pending ? 'opacity-50' : ''}`}
                aria-label={message.pending ? 'Sending' : 'Sent'}
              />
            ))}
        </div>
      </div>
    </div>
  );
}

export default ChatBubble;
