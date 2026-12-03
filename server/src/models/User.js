import mongoose from 'mongoose';

const skillEntrySchema = new mongoose.Schema(
  {
    skillId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Skill',
      required: true,
    },
    level: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
  },
  { _id: false }
);

const availabilitySchema = new mongoose.Schema(
  {
    slots: {
      type: [String],
      default: [],
    },
    mode: {
      type: String,
      enum: ['REMOTE', 'IN_PERSON', 'HYBRID', 'FLEXIBLE'],
      default: 'FLEXIBLE',
    },
    timezone: {
      type: String,
      trim: true,
      default: 'UTC',
    },
  },
  { _id: false }
);

const linksSchema = new mongoose.Schema(
  {
    github: { type: String, trim: true, default: '' },
    linkedin: { type: String, trim: true, default: '' },
    portfolio: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['BUILDER', 'ORGANISER', 'ADMIN'],
      default: 'BUILDER',
    },
    organiserStatus: {
      type: String,
      enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'],
      default: 'NONE',
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
      unique: true,
    },
    photoUrl: {
      type: String,
      trim: true,
      default: null,
    },
    headline: {
      type: String,
      trim: true,
      maxlength: 160,
      default: '',
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    skills: {
      type: [skillEntrySchema],
      default: [],
    },
    roles: {
      type: [String],
      default: [],
    },
    lookingForRoles: {
      type: [String],
      default: [],
    },
    interests: {
      type: [String],
      default: [],
    },
    availability: {
      type: availabilitySchema,
      default: () => ({ slots: [], mode: 'FLEXIBLE', timezone: 'UTC' }),
    },
    experienceLevel: {
      type: Number,
      min: 1,
      max: 4,
      default: 2,
    },
    college: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    links: {
      type: linksSchema,
      default: () => ({ github: '', linkedin: '', portfolio: '' }),
    },
    completeness: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    isBanned: {
      type: Boolean,
      default: false,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    lastPassUndoAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.index({ role: 1, organiserStatus: 1 });
userSchema.index({ isBanned: 1, roles: 1 });
userSchema.index({ 'skills.skillId': 1, 'skills.level': 1 });
userSchema.index({ lastActiveAt: -1 });

const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
