import bcrypt from 'bcrypt';
import { connectDB, disconnectDB } from '../src/config/db.js';
import env from '../src/config/env.js';
import {
  Event,
  EventParticipant,
  Match,
  Message,
  Report,
  Skill,
  Swipe,
  Team,
  TeamMembership,
  User,
} from '../src/models/index.js';
import { calculateProfileCompleteness } from '../src/utils/completeness.js';

const SKILLS_CATALOG = [
  { name: 'React', category: 'Frontend', aliases: ['reactjs'] },
  { name: 'Next.js', category: 'Frontend', aliases: ['nextjs'] },
  { name: 'Tailwind CSS', category: 'Frontend', aliases: ['tailwind'] },
  { name: 'Node.js', category: 'Backend', aliases: ['nodejs', 'express'] },
  { name: 'Python', category: 'Backend', aliases: ['py', 'fastapi'] },
  { name: 'MongoDB', category: 'Database', aliases: ['mongo', 'mongoose'] },
  { name: 'PostgreSQL', category: 'Database', aliases: ['postgres'] },
  { name: 'PyTorch', category: 'ML/AI', aliases: ['torch'] },
  { name: 'TensorFlow', category: 'ML/AI', aliases: ['tf'] },
  { name: 'Figma', category: 'Design', aliases: ['ui/ux'] },
  { name: 'Docker', category: 'DevOps', aliases: ['containers'] },
  { name: 'Kubernetes', category: 'DevOps', aliases: ['k8s'] },
];

const COLLEGES = ['IIT Delhi', 'IIT Bombay', 'BITS Pilani', 'NIT Trichy', 'IIIT Hyderabad', 'DTU'];
const CITIES = ['New Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Pune'];
const INTERESTS_POOL = ['AI', 'Fintech', 'HealthTech', 'Climate', 'EdTech', 'Web3', 'Developer Tools'];
const SLOTS_POOL = ['evenings', 'weekends', 'nights', 'mornings'];

// Deliberately unbalanced role distribution so recommendation scarcity is meaningful
function pickUnbalancedRole(index) {
  const mod = index % 20;
  if (mod < 9) return 'FRONTEND'; // 45%
  if (mod < 14) return 'BACKEND'; // 25%
  if (mod < 17) return 'DESIGN'; // 15%
  if (mod < 19) return 'ML'; // 10%
  return 'DEVOPS'; // 5%
}

function pickLookingFor(role) {
  switch (role) {
    case 'FRONTEND':
      return ['BACKEND', 'DESIGN'];
    case 'BACKEND':
      return ['FRONTEND', 'ML'];
    case 'DESIGN':
      return ['FRONTEND', 'BACKEND'];
    case 'ML':
      return ['BACKEND', 'FRONTEND'];
    default:
      return ['BACKEND', 'FRONTEND'];
  }
}

export async function runSeed() {
  const demoPassword = process.env.SEED_USER_PASSWORD || 'TeamUpDemo123!';
  const adminPassword = env.ADMIN_PASSWORD || demoPassword;
  const [demoHash, adminHash] = await Promise.all([
    bcrypt.hash(demoPassword, 10),
    bcrypt.hash(adminPassword, 10),
  ]);

  // 1. Seed Skills idempotently
  const skillDocs = [];
  for (const s of SKILLS_CATALOG) {
    const doc = await Skill.findOneAndUpdate(
      { name: s.name },
      { $setOnInsert: s },
      { upsert: true, new: true }
    );
    skillDocs.push(doc);
  }

  // 2. Seed Admin & Approved Organiser
  const admin = await User.findOneAndUpdate(
    { email: env.ADMIN_EMAIL.toLowerCase() },
    {
      $setOnInsert: {
        name: 'TeamUp Admin',
        email: env.ADMIN_EMAIL.toLowerCase(),
        passwordHash: adminHash,
        role: 'ADMIN',
        organiserStatus: 'APPROVED',
        username: 'teamup_admin',
        completeness: 100,
      },
    },
    { upsert: true, new: true }
  );

  const organiser = await User.findOneAndUpdate(
    { email: 'organiser@teamup.dev' },
    {
      $setOnInsert: {
        name: 'Priya Organiser',
        email: 'organiser@teamup.dev',
        passwordHash: demoHash,
        role: 'ORGANISER',
        organiserStatus: 'APPROVED',
        username: 'priya_org',
        college: 'IIT Delhi',
        city: 'New Delhi',
        completeness: 90,
      },
    },
    { upsert: true, new: true }
  );

  // 3. Seed 150 Builders with varied skills & unbalanced role distribution
  const builders = [];
  for (let i = 1; i <= 150; i += 1) {
    const email = `builder${String(i).padStart(3, '0')}@teamup.dev`;
    const primaryRole = pickUnbalancedRole(i);
    const lookingForRoles = pickLookingFor(primaryRole);
    const skillA = skillDocs[i % skillDocs.length];
    const skillB = skillDocs[(i + 3) % skillDocs.length];
    const college = COLLEGES[i % COLLEGES.length];
    const city = CITIES[i % CITIES.length];
    const interests = [
      INTERESTS_POOL[i % INTERESTS_POOL.length],
      INTERESTS_POOL[(i + 2) % INTERESTS_POOL.length],
    ];
    const slots = [SLOTS_POOL[i % SLOTS_POOL.length], SLOTS_POOL[(i + 1) % SLOTS_POOL.length]];
    const mode = i % 3 === 0 ? 'REMOTE' : i % 2 === 0 ? 'HYBRID' : 'IN_PERSON';

    const profileDraft = {
      name: `Builder ${String(i).padStart(3, '0')}`,
      email,
      passwordHash: demoHash,
      role: 'BUILDER',
      organiserStatus: 'NONE',
      username: `builder_${String(i).padStart(3, '0')}`,
      headline: `${primaryRole} builder passionate about ${interests[0]}`,
      skills: [
        { skillId: skillA._id, level: (i % 5) + 1 },
        { skillId: skillB._id, level: ((i + 2) % 5) + 1 },
      ],
      roles: [primaryRole],
      lookingForRoles,
      interests,
      availability: { slots, mode, timezone: 'Asia/Kolkata' },
      experienceLevel: (i % 4) + 1,
      college,
      city,
      links: {
        github: `https://github.com/builder-${i}`,
        linkedin: `https://linkedin.com/in/builder-${i}`,
        portfolio: '',
      },
    };
    profileDraft.completeness = calculateProfileCompleteness(profileDraft);

    const builder = await User.findOneAndUpdate(
      { email },
      { $setOnInsert: profileDraft },
      { upsert: true, new: true }
    );
    builders.push(builder);
  }

  // 4. Seed 2 Hackathon Events
  const now = Date.now();
  const builderIds = builders.map((b) => b._id);

  const event1 = await Event.findOneAndUpdate(
    { name: 'TeamUp Winter Hack 2026' },
    {
      $setOnInsert: {
        organiserId: organiser._id,
        name: 'TeamUp Winter Hack 2026',
        description: '48-hour flagship AI & full-stack hackathon.',
        startAt: new Date(now + 2 * 24 * 60 * 60 * 1000),
        endAt: new Date(now + 4 * 24 * 60 * 60 * 1000),
        teamMin: 2,
        teamMax: 4,
        themes: ['AI', 'Fintech', 'Climate'],
        teamDeadline: new Date(now + 3 * 24 * 60 * 60 * 1000),
        participants: builderIds,
      },
    },
    { upsert: true, new: true }
  );

  const event2 = await Event.findOneAndUpdate(
    { name: 'BuildForBharat Spring Sprint' },
    {
      $setOnInsert: {
        organiserId: organiser._id,
        name: 'BuildForBharat Spring Sprint',
        description: 'Civic-tech and healthcare innovation sprint.',
        startAt: new Date(now + 10 * 24 * 60 * 60 * 1000),
        endAt: new Date(now + 12 * 24 * 60 * 60 * 1000),
        teamMin: 2,
        teamMax: 4,
        themes: ['HealthTech', 'EdTech', 'Developer Tools'],
        teamDeadline: new Date(now + 11 * 24 * 60 * 60 * 1000),
        participants: builderIds.slice(0, 80),
      },
    },
    { upsert: true, new: true }
  );

  // Sync EventParticipant records idempotently
  const epOps = [];
  for (const bId of builderIds) {
    epOps.push({
      updateOne: {
        filter: { eventId: event1._id, userId: bId },
        update: { $setOnInsert: { eventId: event1._id, userId: bId, status: 'ACTIVE' } },
        upsert: true,
      },
    });
  }
  for (const bId of builderIds.slice(0, 80)) {
    epOps.push({
      updateOne: {
        filter: { eventId: event2._id, userId: bId },
        update: { $setOnInsert: { eventId: event2._id, userId: bId, status: 'ACTIVE' } },
        upsert: true,
      },
    });
  }
  if (epOps.length > 0) await EventParticipant.bulkWrite(epOps);

  // 5. Seed 20 Matches with mutual swipes and chat conversations
  for (let i = 0; i < 20; i += 1) {
    const userA = builders[i * 2];
    const userB = builders[i * 2 + 1];
    const ev = i < 14 ? event1 : event2;

    await Swipe.updateOne(
      { eventId: ev._id, fromUser: userA._id, targetType: 'USER', targetId: userB._id },
      { $setOnInsert: { action: 'LIKE', lastActionAt: new Date() } },
      { upsert: true }
    );
    await Swipe.updateOne(
      { eventId: ev._id, fromUser: userB._id, targetType: 'USER', targetId: userA._id },
      { $setOnInsert: { action: 'LIKE', lastActionAt: new Date() } },
      { upsert: true }
    );

    const sortedUsers = [String(userA._id), String(userB._id)].sort();
    const pairKey = sortedUsers.join(':');
    const match = await Match.findOneAndUpdate(
      { eventId: ev._id, pairKey },
      {
        $setOnInsert: {
          eventId: ev._id,
          users: sortedUsers,
          pairKey,
          lastMessageAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    await Message.updateOne(
      { matchId: match._id, from: userA._id, clientId: `seed-msg-1-${i}` },
      {
        $setOnInsert: {
          text: `Hey ${userB.name}! Saw our high compatibility score—want to team up?`,
          readBy: [userA._id, userB._id],
        },
      },
      { upsert: true }
    );
    await Message.updateOne(
      { matchId: match._id, from: userB._id, clientId: `seed-msg-2-${i}` },
      {
        $setOnInsert: {
          text: `Hey ${userA.name}! Yes, let's build something together for ${ev.name}.`,
          readBy: [userB._id],
        },
      },
      { upsert: true }
    );
  }

  // 6. Seed 10 Teams in varied states (OPEN, FULL, LOCKED)
  // Builders 50..89 are used so earlier matched builders can still swipe/test teams
  let cursorIdx = 50;
  for (let t = 1; t <= 10; t += 1) {
    const ev = t <= 7 ? event1 : event2;
    const teamName = `Seed Squad ${String(t).padStart(2, '0')}`;
    const status = t <= 5 ? 'OPEN' : t <= 8 ? 'FULL' : 'LOCKED';
    const maxSize = 4;
    const memberCount = status === 'OPEN' ? 2 : 4;
    const members = builders.slice(cursorIdx, cursorIdx + memberCount).map((b) => b._id);
    cursorIdx += memberCount;

    const existingTeam = await Team.findOne({ eventId: ev._id, name: teamName });
    const team =
      existingTeam ||
      (await Team.create({
        eventId: ev._id,
        name: teamName,
        captainId: members[0],
        members,
        maxSize,
        openRoles: status === 'OPEN' ? ['BACKEND', 'DESIGN'] : [],
        status,
      }));

    for (let mIdx = 0; mIdx < members.length; mIdx += 1) {
      await TeamMembership.updateOne(
        { eventId: ev._id, userId: members[mIdx] },
        {
          $setOnInsert: {
            eventId: ev._id,
            teamId: team._id,
            userId: members[mIdx],
            role: mIdx === 0 ? 'CAPTAIN' : 'MEMBER',
          },
        },
        { upsert: true }
      );
    }
  }

  // 7. Seed 3 Reports idempotently
  const sampleReports = [
    {
      reporterId: builders[100]._id,
      reportedUserId: builders[140]._id,
      eventId: event1._id,
      reason: 'Spam messages',
      details: 'Repeated unsolicited links in chat.',
      status: 'OPEN',
    },
    {
      reporterId: builders[101]._id,
      reportedUserId: builders[141]._id,
      eventId: event1._id,
      reason: 'Inappropriate profile headline',
      details: 'Violates hackathon code of conduct.',
      status: 'REVIEWED',
    },
    {
      reporterId: builders[102]._id,
      reportedUserId: builders[142]._id,
      eventId: event2._id,
      reason: 'Fake credentials',
      details: 'Misleading project claims.',
      status: 'OPEN',
    },
  ];

  for (const r of sampleReports) {
    await Report.updateOne(
      { reporterId: r.reporterId, reportedUserId: r.reportedUserId, reason: r.reason },
      { $setOnInsert: r },
      { upsert: true }
    );
  }

  return {
    adminEmail: admin.email,
    organiserEmail: organiser.email,
    buildersCount: builders.length,
    eventsCount: 2,
    matchesCount: 20,
    teamsCount: 10,
    reportsCount: 3,
  };
}

const isDirectRun =
  process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/scripts/seed.js');

if (isDirectRun) {
  connectDB()
    .then(() => runSeed())
    .then((summary) => {
      console.log('Seed completed successfully:', summary);
      return disconnectDB();
    })
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await disconnectDB().catch(() => {});
      process.exit(1);
    });
}
