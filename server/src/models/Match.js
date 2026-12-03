import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    users: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 2,
        message: 'Match must contain exactly two users',
      },
    },
    pairKey: {
      type: String,
      required: true,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    isBlocked: {
      type: Boolean,
      default: false,
    },
    blockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

matchSchema.index({ eventId: 1, pairKey: 1 }, { unique: true });
matchSchema.index({ users: 1, lastMessageAt: -1 });

const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
export default Match;
