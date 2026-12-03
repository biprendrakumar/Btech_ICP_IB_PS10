import mongoose from 'mongoose';

const teamMembershipSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['CAPTAIN', 'MEMBER'],
      default: 'MEMBER',
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

teamMembershipSchema.index({ eventId: 1, userId: 1 }, { unique: true });
teamMembershipSchema.index({ teamId: 1 });

const TeamMembership =
  mongoose.models.TeamMembership || mongoose.model('TeamMembership', teamMembershipSchema);
export default TeamMembership;
