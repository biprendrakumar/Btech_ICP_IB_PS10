import mongoose from 'mongoose';

const eventParticipantSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'LEFT'],
      default: 'ACTIVE',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

eventParticipantSchema.index({ eventId: 1, userId: 1 }, { unique: true });
eventParticipantSchema.index({ userId: 1, status: 1 });

const EventParticipant =
  mongoose.models.EventParticipant || mongoose.model('EventParticipant', eventParticipantSchema);
export default EventParticipant;
