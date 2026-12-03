import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    captainId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    members: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    maxSize: {
      type: Number,
      required: true,
      min: 2,
      max: 10,
      default: 4,
    },
    openRoles: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['OPEN', 'FULL', 'LOCKED'],
      default: 'OPEN',
    },
  },
  { timestamps: true }
);

teamSchema.index({ eventId: 1, status: 1 });
teamSchema.index({ eventId: 1, members: 1 });
teamSchema.index({ eventId: 1, name: 1 }, { unique: true });

const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);
export default Team;
