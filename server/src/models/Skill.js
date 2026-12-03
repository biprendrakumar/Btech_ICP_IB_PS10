import mongoose from 'mongoose';

const skillSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'General',
    },
    aliases: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

skillSchema.index({ category: 1 });

const Skill = mongoose.models.Skill || mongoose.model('Skill', skillSchema);
export default Skill;
