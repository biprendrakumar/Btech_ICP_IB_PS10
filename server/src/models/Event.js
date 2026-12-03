import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema(
  {
    organiserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 140,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    teamMin: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      default: 2,
    },
    teamMax: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      default: 4,
    },
    themes: {
      type: [String],
      default: [],
    },
    teamDeadline: {
      type: Date,
      required: true,
    },
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
  },
  { timestamps: true }
);

eventSchema.index({ organiserId: 1 });
eventSchema.index({ startAt: 1, endAt: 1 });

const Event = mongoose.models.Event || mongoose.model('Event', eventSchema);
export default Event;
