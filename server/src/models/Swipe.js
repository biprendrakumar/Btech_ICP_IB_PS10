import mongoose from 'mongoose';

const swipeSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetType: {
      type: String,
      enum: ['USER', 'TEAM'],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    action: {
      type: String,
      enum: ['LIKE', 'PASS', 'SUPER'],
      required: true,
    },
    lastActionAt: {
      type: Date,
      default: Date.now,
    },
    undoCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

swipeSchema.index({ eventId: 1, fromUser: 1, targetType: 1, targetId: 1 }, { unique: true });
swipeSchema.index({ fromUser: 1, lastActionAt: -1 });
swipeSchema.index({ eventId: 1, targetType: 1, targetId: 1, action: 1 });

const Swipe = mongoose.models.Swipe || mongoose.model('Swipe', swipeSchema);
export default Swipe;
