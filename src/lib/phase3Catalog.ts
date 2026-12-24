/**
 * Shared deterministic Phase 3 catalogs and helpers for:
 *  - Function 10: Fight Arena (AI Opponents, Arena Rank curve, Level-Adaptive Question Fallbacks)
 *  - Function 11: Lucky Royale (Transparent Predetermined Milestone Reward Track - Zero Gambling)
 *  - Function 12: Virtual Shop (6 Cosmetic/Decorative Categories - Zero Gameplay Advantage)
 *  - Function 13: Achievements & Rewards (8 Categories evaluated strictly on server ledger)
 *
 * Pure TypeScript only (zero binary/image imports) so both server.ts and browser bundle share exact IDs.
 */

import type {
  AchievementCategory,
  AchievementDefinition,
  ArenaAbilitySlot,
  ArenaAbilityTier,
  ArenaAiOpponent,
  ArenaGameMode,
  ArenaLevelProgress,
  ArenaQuestionDifficulty,
  RoyaleRewardItem,
  ShopCategory,
  ShopItemDefinition,
} from './types';

// --- Function 10: Fight Arena Catalog ---
export interface ArenaRankThreshold {
  arenaLevel: number;
  title: string;
  arenaXpRequired: number;
}

export const ARENA_RANK_TABLE: ArenaRankThreshold[] = [
  {arenaLevel: 1, title: 'Initiate', arenaXpRequired: 0},
  {arenaLevel: 2, title: 'Aspirant', arenaXpRequired: 80},
  {arenaLevel: 3, title: 'Challenger', arenaXpRequired: 200},
  {arenaLevel: 4, title: 'Tactician', arenaXpRequired: 360},
  {arenaLevel: 5, title: 'Vanguard', arenaXpRequired: 560},
  {arenaLevel: 6, title: 'Guardian', arenaXpRequired: 820},
  {arenaLevel: 7, title: 'Strategist', arenaXpRequired: 1140},
  {arenaLevel: 8, title: 'Champion', arenaXpRequired: 1520},
  {arenaLevel: 9, title: 'Sage Warrior', arenaXpRequired: 1980},
  {arenaLevel: 10, title: 'Grandmaster', arenaXpRequired: 2520},
];

export const ARENA_DAILY_COIN_CAP = 30;
export const ARENA_TOTAL_ROUNDS = 4;
export const ARENA_DEFAULT_DURATION_SEC = 120;
export const ARENA_TRAINING_DURATION_SEC = 600;

export const ARENA_MODE_CONFIG: Record<
  ArenaGameMode,
  {
    id: ArenaGameMode;
    label: string;
    subtitle: string;
    durationSec: number;
    description: string;
    rewardsEligible: boolean;
  }
> = {
  practice: {
    id: 'practice',
    label: 'Practice Arena',
    subtitle: 'Real-Time AI Duel',
    durationSec: 120,
    description:
      'Move, dodge, and strike with 20/30/40 HP attacks or 50 HP Superpowers — each powered by a server-validated subject question.',
    rewardsEligible: true,
  },
  ranked: {
    id: 'ranked',
    label: 'Ranked Arena',
    subtitle: 'Rated AI Ladder',
    durationSec: 120,
    description:
      'Calibrated ranked duel against stronger AI behavior that updates your AI Arena Ladder rating separately from live Online PvP.',
    rewardsEligible: true,
  },
  training: {
    id: 'training',
    label: 'Training Arena',
    subtitle: 'Sandbox & Mastery',
    durationSec: 600,
    description:
      'Test movement, 6 cameras, cooldowns, and all unlocked abilities against a regenerating construct. Zero farmable XP/coins.',
    rewardsEligible: false,
  },
  challenge: {
    id: 'challenge',
    label: 'Challenge Arena',
    subtitle: 'Superpower Focus',
    durationSec: 150,
    description:
      'Focused subject & uploaded-notes mastery mode where solving study questions unlocks high-tier Superpowers faster.',
    rewardsEligible: true,
  },
};

export const ARENA_WRONG_ANSWER_COOLDOWN_MS = 2500;
export const ARENA_MAX_RADIUS_METERS = 8.55;

export const ARENA_DAMAGE_TIERS: Record<
  ArenaAbilityTier,
  {
    tierLabel: ArenaAbilitySlot['tierLabel'];
    damage: 10 | 20 | 30 | 40 | 50;
    cooldownMs: number;
    rangeMeters: number;
    maxUses: number | null;
    requiresUnlock: boolean;
    requiresQuestion: boolean;
    isSuperpower: boolean;
  }
> = {
  basic: {
    tierLabel: 'Basic',
    damage: 20,
    cooldownMs: 1600,
    rangeMeters: 6.5,
    maxUses: null,
    requiresUnlock: false,
    requiresQuestion: true,
    isSuperpower: false,
  },
  advanced: {
    tierLabel: 'Advanced',
    damage: 30,
    cooldownMs: 3200,
    rangeMeters: 9.0,
    maxUses: null,
    requiresUnlock: false,
    requiresQuestion: true,
    isSuperpower: false,
  },
  rare: {
    tierLabel: 'Rare',
    damage: 40,
    cooldownMs: 4800,
    rangeMeters: 11.5,
    maxUses: null,
    requiresUnlock: false,
    requiresQuestion: true,
    isSuperpower: false,
  },
  epic: {
    tierLabel: 'Epic',
    damage: 50,
    cooldownMs: 7500,
    rangeMeters: 13.5,
    maxUses: 3,
    requiresUnlock: false,
    requiresQuestion: true,
    isSuperpower: true,
  },
  ultimate: {
    tierLabel: 'Ultimate',
    damage: 50,
    cooldownMs: 9500,
    rangeMeters: 15.0,
    maxUses: 2,
    requiresUnlock: false,
    requiresQuestion: true,
    isSuperpower: true,
  },
};

export interface HeroBattleAbilityBlueprint {
  basicName: string;
  basicHindiName: string;
  basicSummary: string;
  basicVfx: ArenaAbilitySlot['vfxKind'];
  abilitiesMeta: [
    {name: string; hindiName: string; summary: string; vfx: ArenaAbilitySlot['vfxKind']},
    {name: string; hindiName: string; summary: string; vfx: ArenaAbilitySlot['vfxKind']},
    {name: string; hindiName: string; summary: string; vfx: ArenaAbilitySlot['vfxKind']},
    {name: string; hindiName: string; summary: string; vfx: ArenaAbilitySlot['vfxKind']},
  ];
}

export const HERO_BATTLE_BLUEPRINTS: Record<string, HeroBattleAbilityBlueprint> = {
  'shri-ram': {
    basicName: 'Dharma Strike',
    basicHindiName: 'धर्म प्रहार',
    basicSummary: 'Fast disciplined strike opening combat while charging celestial bow powers.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Kodanda', hindiName: 'कोदण्ड बाण', summary: 'Precision sacred arrow fired from the golden bow Kodanda.', vfx: 'arrow'},
      {name: 'Agneyastra', hindiName: 'अग्नेयास्त्र', summary: 'Radiant solar-fire arrow illuminating the path of dharma.', vfx: 'flame'},
      {name: 'Varunastra', hindiName: 'वरुणास्त्र', summary: 'Focused water-element wave restoring balance and force.', vfx: 'water'},
      {name: 'Brahmastra', hindiName: 'ब्रह्मास्त्र', summary: 'Supreme golden celestial mandala invoked through wisdom.', vfx: 'chakra'},
    ],
  },
  'shri-krishna': {
    basicName: 'Flute Wave',
    basicHindiName: 'वेणु तरंग',
    basicSummary: 'Swift harmonic pulse keeping calm spacing in real-time sparring.',
    basicVfx: 'lotus',
    abilitiesMeta: [
      {name: 'Kaumodaki', hindiName: 'कौमोदकी', summary: 'Legendary golden mace strike symbolizing principled resolve.', vfx: 'slash'},
      {name: 'Panchajanya', hindiName: 'पांचजन्य', summary: 'Resonant conch wave sweeping the coliseum ground.', vfx: 'water'},
      {name: 'Guidance', hindiName: 'दिव्य मार्गदर्शन', summary: 'Focused azure light arc revealing tactical openings.', vfx: 'lightning'},
      {name: 'Sudarshana', hindiName: 'सुदर्शन चक्र', summary: 'Ultimate spinning disc of pure clarity and cosmic precision.', vfx: 'chakra'},
    ],
  },
  hanuman: {
    basicName: 'Valor Strike',
    basicHindiName: 'वीर प्रहार',
    basicSummary: 'Swift close-range strike driven by fearless agility.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Gada', hindiName: 'गदा', summary: 'Powerful golden mace sweep across the sandstone arena.', vfx: 'gale'},
      {name: 'Vayu Speed', hindiName: 'वायु वेग', summary: 'Wind-swift cyclone burst spiraling toward the opponent.', vfx: 'gale'},
      {name: 'Ashta Siddhi', hindiName: 'अष्ट सिद्धि', summary: 'Radiant eight-fold energy ring of adaptable mastery.', vfx: 'flame'},
      {name: 'Sanjeevani', hindiName: 'संजीवनी', summary: 'Blazing golden-emerald surge of unstoppable devotion.', vfx: 'lotus'},
    ],
  },
  lakshmana: {
    basicName: 'Sentinel Jab',
    basicHindiName: 'रक्षक प्रहार',
    basicSummary: 'Disciplined quick strike holding the central platform.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Divine Bow', hindiName: 'दिव्य धनुष', summary: 'Swift precision arrow anchored by steady posture.', vfx: 'arrow'},
      {name: 'Vigilance', hindiName: 'सतर्कता', summary: 'Emerald energy sweep pushing opponents back.', vfx: 'gale'},
      {name: 'Celestial', hindiName: 'देवी बाण', summary: 'Radiant sky-forged arrow honed through vigilance.', vfx: 'lotus'},
      {name: 'Indrastra', hindiName: 'इन्द्रास्त्र', summary: 'Ultimate cascading thunder-arrow volley across the sky.', vfx: 'lightning'},
    ],
  },
  arjuna: {
    basicName: 'Quick Draw',
    basicHindiName: 'द्रुत बाण',
    basicSummary: 'Rapid practice arrow fired in rhythm with footwork.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Gandiva', hindiName: 'गाण्डीव धनुष', summary: 'Laser-sharp precision volley drawn from the celestial Gandiva.', vfx: 'arrow'},
      {name: 'Varunastra', hindiName: 'वरुणास्त्र', summary: 'Fluid azure stream sweeping across the arena ring.', vfx: 'water'},
      {name: 'Agneyastra', hindiName: 'अग्नेयास्त्र', summary: 'Focused arc of solar flame lighting the chosen target.', vfx: 'flame'},
      {name: 'Pashupatastra', hindiName: 'पाशुपतास्त्र', summary: 'Ultimate sapphire-gold boon earned through discipline.', vfx: 'lightning'},
    ],
  },
  bhima: {
    basicName: 'Gada Attack',
    basicHindiName: 'गदा प्रहार',
    basicSummary: 'Heavy golden Gada arc swing anchored by disciplined footwork and wind-born momentum.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Strength', hindiName: 'बल प्रहार', summary: 'Decisive stance strike shaking the stone floor.', vfx: 'gale'},
      {name: 'Gada Yuddha', hindiName: 'गदा युद्ध', summary: 'Heavy golden mace arc built on sheer balance and power.', vfx: 'slash'},
      {name: 'Vayu Force', hindiName: 'वायु शक्ति', summary: 'Superpower cyclone wave of unstoppable wind-born energy.', vfx: 'gale'},
      {name: 'Mahabal', hindiName: 'महाबल', summary: 'Ultimate tempest shockwave echoing across the coliseum.', vfx: 'lightning'},
    ],
  },
  karna: {
    basicName: 'Surya Bolt',
    basicHindiName: 'सूर्य बाण',
    basicSummary: 'Crisp sunlit arrow keeping steady duel tempo.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Archery', hindiName: 'असाधारण', summary: 'Masterful marksmanship refined through lifelong grit.', vfx: 'arrow'},
      {name: 'Nagastra', hindiName: 'नागास्त्र', summary: 'Swift winding energy streak demanding exact timing.', vfx: 'water'},
      {name: 'Vijaya', hindiName: 'विजय धनुष', summary: 'Golden bow burst of unwavering willpower.', vfx: 'flame'},
      {name: 'Vasavi Shakti', hindiName: 'वासवी शक्ति', summary: 'Ultimate blazing spear of golden radiance.', vfx: 'lightning'},
    ],
  },
  bhishma: {
    basicName: 'Honor Guard',
    basicHindiName: 'गौरव प्रहार',
    basicSummary: 'Measured tactical strike honed across generations.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Divine Bow', hindiName: 'दिव्य धनुष', summary: 'Seasoned precision arrow backed by decades of discipline.', vfx: 'arrow'},
      {name: 'Warfare', hindiName: 'रण कौशल', summary: 'Strategic silver shockwave reading every opening.', vfx: 'gale'},
      {name: 'Pratigna', hindiName: 'प्रतिज्ञा शक्ति', summary: 'Unshakeable oath crest radiating crystalline light.', vfx: 'lotus'},
      {name: 'Ichha Mrityu', hindiName: 'इच्छा मृत्यु', summary: 'Ultimate serene silver-gold burst of supreme composure.', vfx: 'chakra'},
    ],
  },
  ghatotkacha: {
    basicName: 'Twilight Swing',
    basicHindiName: 'संध्या प्रहार',
    basicSummary: 'Nimble sweeping blow built on giant-hearted strength.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Aerial', hindiName: 'आकाश गमन', summary: 'Soaring leap slam descending cleanly onto the platform.', vfx: 'gale'},
      {name: 'Maya Yuddha', hindiName: 'माया युद्ध', summary: 'Clever amethyst energy ring shifting the duel tempo.', vfx: 'lotus'},
      {name: 'Illusion', hindiName: 'मोहिनी शक्ति', summary: 'Shifting mirage arcs dazzling the opponent.', vfx: 'chakra'},
      {name: 'Super Strength', hindiName: 'अतुल बल', summary: 'Ultimate violet-gold shockwave across the sandstone ring.', vfx: 'lightning'},
    ],
  },
  ravana: {
    basicName: 'Lanka Strike',
    basicHindiName: 'लंका प्रहार',
    basicSummary: 'Commanding royal strike paced by scholarly discipline.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Warfare', hindiName: 'रण कौशल', summary: 'Calculated crimson-gold wave across the battleground.', vfx: 'flame'},
      {name: 'Maya', hindiName: 'माया शक्ति', summary: 'Intricate illusion ring testing sharpest discernment.', vfx: 'lotus'},
      {name: 'Knowledge', hindiName: 'देवी ज्ञान', summary: 'Radiant golden resonance of vast encyclopedic mastery.', vfx: 'chakra'},
      {name: 'Shiva Devotion', hindiName: 'शिव भक्ति', summary: 'Ultimate obsidian-crimson celestial surge of intense penance.', vfx: 'lightning'},
    ],
  },
};

export function buildHeroAbilitySlots(
  heroId: string,
  unlockedTiers: ReadonlySet<ArenaAbilityTier> | ReadonlyArray<ArenaAbilityTier>,
  abilityUses: Record<string, number> = {},
  cooldownEndsAtMs: Record<string, number> = {},
  nowMs: number = Date.now(),
  mode: ArenaGameMode = 'practice',
): ArenaAbilitySlot[] {
  const unlocked = unlockedTiers instanceof Set ? unlockedTiers : new Set(unlockedTiers);
  const bp = HERO_BATTLE_BLUEPRINTS[heroId] || HERO_BATTLE_BLUEPRINTS.bhima;

  const tiers: Array<{
    slotId: string;
    tier: ArenaAbilityTier;
    name: string;
    hindiName: string;
    summary: string;
    vfxKind: ArenaAbilitySlot['vfxKind'];
  }> = [
    {
      slotId: 'basic',
      tier: 'basic',
      name: bp.basicName,
      hindiName: bp.basicHindiName,
      summary: bp.basicSummary,
      vfxKind: bp.basicVfx,
    },
    {
      slotId: 'advanced',
      tier: 'advanced',
      name: bp.abilitiesMeta[0].name,
      hindiName: bp.abilitiesMeta[0].hindiName,
      summary: bp.abilitiesMeta[0].summary,
      vfxKind: bp.abilitiesMeta[0].vfx,
    },
    {
      slotId: 'rare',
      tier: 'rare',
      name: bp.abilitiesMeta[1].name,
      hindiName: bp.abilitiesMeta[1].hindiName,
      summary: bp.abilitiesMeta[1].summary,
      vfxKind: bp.abilitiesMeta[1].vfx,
    },
    {
      slotId: 'epic',
      tier: 'epic',
      name: bp.abilitiesMeta[2].name,
      hindiName: bp.abilitiesMeta[2].hindiName,
      summary: bp.abilitiesMeta[2].summary,
      vfxKind: bp.abilitiesMeta[2].vfx,
    },
    {
      slotId: 'ultimate',
      tier: 'ultimate',
      name: bp.abilitiesMeta[3].name,
      hindiName: bp.abilitiesMeta[3].hindiName,
      summary: bp.abilitiesMeta[3].summary,
      vfxKind: bp.abilitiesMeta[3].vfx,
    },
  ];

  return tiers.map((t) => {
    const cfg = ARENA_DAMAGE_TIERS[t.tier];
    const isUnlocked = true;
    const cdEnd = cooldownEndsAtMs[t.slotId] ?? 0;
    const cooldownRemainingMs = Math.max(0, cdEnd - nowMs);
    return {
      slotId: t.slotId,
      tier: t.tier,
      tierLabel: cfg.tierLabel,
      name: t.name,
      hindiName: t.hindiName,
      summary: t.summary,
      damage: cfg.damage,
      cooldownMs: mode === 'training' ? Math.round(cfg.cooldownMs * 0.65) : cfg.cooldownMs,
      rangeMeters: cfg.rangeMeters,
      maxUses: cfg.maxUses,
      requiresUnlock: false,
      requiresQuestion: cfg.requiresQuestion,
      isSuperpower: cfg.isSuperpower,
      unlocked: isUnlocked && unlocked.size >= 0,
      usesUsed: abilityUses[t.slotId] ?? 0,
      cooldownRemainingMs,
      vfxKind: t.vfxKind,
    };
  });
}

export function computeArenaProgress(rawArenaXp: number): ArenaLevelProgress {
  const arenaXp = Math.max(0, Math.floor(Number.isFinite(rawArenaXp) ? rawArenaXp : 0));
  const maxArenaLevel = ARENA_RANK_TABLE.length;
  let idx = 0;
  while (
    idx + 1 < ARENA_RANK_TABLE.length &&
    arenaXp >= ARENA_RANK_TABLE[idx + 1].arenaXpRequired
  ) {
    idx += 1;
  }
  const current = ARENA_RANK_TABLE[idx];
  const isMaxLevel = current.arenaLevel >= maxArenaLevel;
  const next = isMaxLevel ? current : ARENA_RANK_TABLE[idx + 1];
  const span = isMaxLevel ? 1 : Math.max(1, next.arenaXpRequired - current.arenaXpRequired);
  const xpInto = isMaxLevel ? span : Math.max(0, arenaXp - current.arenaXpRequired);
  const progressPercent = isMaxLevel
    ? 100
    : Math.min(100, Math.max(0, Math.round((xpInto / span) * 100)));

  return {
    arenaLevel: current.arenaLevel,
    title: current.title,
    arenaXp,
    currentThreshold: current.arenaXpRequired,
    nextThreshold: next.arenaXpRequired,
    xpRemaining: isMaxLevel ? 0 : Math.max(0, next.arenaXpRequired - arenaXp),
    progressPercent,
    isMaxLevel,
  };
}

export const ARENA_AI_OPPONENTS: ArenaAiOpponent[] = [
  {
    id: 'ai-vedic-automaton',
    name: 'Vedic Automaton',
    title: 'Bronze Training Construct',
    difficulty: 'Foundation',
    minStudentLevel: 1,
    hp: 200,
    accentHex: '#38BDF8',
    arenaXpWinBonus: 30,
    coinWinBonus: 6,
    description:
      'Clockwork sandstone guardian with steady melee strikes, ideal for learning movement and superpower timing.',
  },
  {
    id: 'ai-tarka-sentinel',
    name: 'Tarkashastra Sentinel',
    title: 'Keeper of Logic Pillars',
    difficulty: 'Intermediate',
    minStudentLevel: 3,
    hp: 200,
    accentHex: '#A855F7',
    arenaXpWinBonus: 45,
    coinWinBonus: 8,
    description:
      'Agile silver-violet sentinel that closes distance faster and rewards blocking and smart superpower unlocks.',
  },
  {
    id: 'ai-astra-mirror',
    name: 'Astra Mirror Construct',
    title: 'Resonant Tactical Twin',
    difficulty: 'Advanced',
    minStudentLevel: 7,
    hp: 200,
    accentHex: '#F59E0B',
    arenaXpWinBonus: 60,
    coinWinBonus: 10,
    description:
      'High-tempo golden guardian that pressures positioning across the circular platform.',
  },
  {
    id: 'ai-chakravyuha-warden',
    name: 'Chakravyuha Warden',
    title: 'Grand Citadel Examiner',
    difficulty: 'Master',
    minStudentLevel: 12,
    hp: 200,
    accentHex: '#EF4444',
    arenaXpWinBonus: 80,
    coinWinBonus: 12,
    description:
      'Bot_ brain’s toughest coliseum champion requiring quick footwork and Epic/Ultimate superpower mastery.',
  },
];

export interface ArenaQuestionTemplate {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  subject: string;
  tier: 'Foundation' | 'Intermediate' | 'Advanced' | 'Master';
  difficulty: ArenaQuestionDifficulty;
}

export const ARENA_FALLBACK_QUESTION_BANK: ArenaQuestionTemplate[] = [
  // Foundation / Easy
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Science',
    prompt: 'Which gas do green plants absorb from the air to make food during photosynthesis?',
    options: ['Oxygen', 'Carbon dioxide', 'Nitrogen', 'Helium'],
    correctIndex: 1,
    explanation: 'Plants take in carbon dioxide through stomata and combine it with water and sunlight to produce glucose and oxygen.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Mathematics',
    prompt: 'What is the value of 3/4 expressed as a percentage?',
    options: ['25%', '50%', '75%', '80%'],
    correctIndex: 2,
    explanation: 'Dividing 3 by 4 gives 0.75, and multiplying by 100 converts it to 75%.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Geography',
    prompt: 'Which process turns liquid water into water vapor as it rises into the atmosphere?',
    options: ['Condensation', 'Evaporation', 'Precipitation', 'Freezing'],
    correctIndex: 1,
    explanation: 'Evaporation occurs when thermal energy warms surface water molecules enough to enter the gas phase.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'History',
    prompt: 'Why did early river-valley civilizations settle near rivers such as the Indus, Nile, and Tigris?',
    options: [
      'Rivers prevented all trade',
      'Fertile soil and freshwater supported farming',
      'Rivers froze year-round for ice houses',
      'Mountains could not exist near rivers',
    ],
    correctIndex: 1,
    explanation: 'Seasonal river floods deposited nutrient-rich silt and provided reliable water for irrigation and transport.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Computer Science',
    prompt: 'In computing, which unit is made up of 8 bits?',
    options: ['Nibble', 'Byte', 'Kilohertz', 'Pixel'],
    correctIndex: 1,
    explanation: 'One byte equals 8 binary bits and can represent 256 distinct values (from 0 to 255).',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'English',
    prompt: 'In the sentence "Arjuna aimed the shining bow carefully," what part of speech is "carefully"?',
    options: ['Noun', 'Adjective', 'Adverb', 'Preposition'],
    correctIndex: 2,
    explanation: '"Carefully" modifies the verb "aimed," telling how the action was performed, so it is an adverb.',
  },

  // Intermediate / Medium
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Physics',
    prompt: 'According to Newton’s Second Law (F = m × a), if mass doubles and acceleration stays constant, what happens to net force?',
    options: ['It halves', 'It stays the same', 'It doubles', 'It becomes zero'],
    correctIndex: 2,
    explanation: 'Net force is directly proportional to mass when acceleration is unchanged, so 2 × m produces 2 × F.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Mathematics',
    prompt: 'A right triangle has legs of length 6 cm and 8 cm. What is the length of its hypotenuse?',
    options: ['10 cm', '12 cm', '14 cm', '48 cm'],
    correctIndex: 0,
    explanation: 'By the Pythagorean theorem, √(6² + 8²) = √(36 + 64) = √100 = 10 cm.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Biology',
    prompt: 'Which organelle is primarily responsible for producing cellular ATP energy via respiration?',
    options: ['Golgi apparatus', 'Mitochondrion', 'Ribosome', 'Lysosome'],
    correctIndex: 1,
    explanation: 'Mitochondria carry out aerobic cellular respiration, converting nutrients into usable ATP.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Chemistry',
    prompt: 'What is the pH of a neutral aqueous solution at 25°C?',
    options: ['0', '3', '7', '14'],
    correctIndex: 2,
    explanation: 'Pure water at 25°C has equal H⁺ and OH⁻ concentrations, giving a neutral pH of 7.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Computer Science',
    prompt: 'What is the worst-case time complexity of binary search on a sorted array of n items?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
    correctIndex: 1,
    explanation: 'Binary search halves the remaining search interval on every comparison, taking at most O(log₂ n) steps.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'History',
    prompt: 'Which astronomical contribution is the ancient Indian mathematician Aryabhata famous for?',
    options: [
      'Inventing the steam locomotive',
      'Explaining Earth’s rotation on its axis and lunar eclipses via shadows',
      'Discovering penicillin in soil',
      'Drafting the Magna Carta',
    ],
    correctIndex: 1,
    explanation: 'In the Aryabhatiya (499 CE), Aryabhata reasoned that Earth rotates on its axis and eclipses occur from planetary shadows.',
  },

  // Advanced & Master / Hard
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Physics',
    prompt: 'If light passes from air (n ≈ 1.0) into glass (n ≈ 1.5), how do its speed and wavelength change?',
    options: [
      'Both increase while frequency drops',
      'Both decrease while frequency stays constant',
      'Frequency increases while speed stays constant',
      'Only direction changes; speed is unaffected',
    ],
    correctIndex: 1,
    explanation: 'Frequency stays constant across media boundaries, while speed v = c/n and wavelength λ = v/f both decrease in denser media.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Mathematics',
    prompt: 'What is the derivative of f(x) = 3x² − 4x + 7 with respect to x?',
    options: ['6x − 4', '3x − 4', '6x² − 4', 'x³ − 2x²'],
    correctIndex: 0,
    explanation: 'Applying the power rule gives d/dx(3x²) = 6x, d/dx(−4x) = −4, and d/dx(7) = 0.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Chemistry',
    prompt: 'In an exothermic reaction, how does the enthalpy of products compare to reactants (ΔH)?',
    options: [
      'Products have higher enthalpy (ΔH > 0)',
      'Products have lower enthalpy (ΔH < 0)',
      'Enthalpy never changes in reactions',
      'Entropy always equals zero',
    ],
    correctIndex: 1,
    explanation: 'Exothermic processes release heat to the surroundings, leaving products at lower enthalpy (negative ΔH).',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Computer Science',
    prompt: 'Which data structure follows Last-In, First-Out (LIFO) ordering and underpins function call frames?',
    options: ['Queue', 'Stack', 'Hash Table', 'Trie'],
    correctIndex: 1,
    explanation: 'A stack pushes new elements on top and pops the most recently added item first (LIFO).',
  },
  {
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Mathematics',
    prompt: 'For any invertible square matrix A, what does A · A⁻¹ equal?',
    options: ['Zero matrix O', 'Identity matrix I', 'Transpose Aᵀ', 'Determinant det(A)'],
    correctIndex: 1,
    explanation: 'By definition, multiplying a square matrix by its inverse yields the multiplicative identity matrix I.',
  },
  {
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Biology',
    prompt: 'During DNA replication, why is the lagging strand synthesized in Okazaki fragments?',
    options: [
      'DNA polymerase only adds nucleotides in the 5′ → 3′ direction',
      'RNA cannot form hydrogen bonds',
      'Helicase reverses direction every base pair',
      'Mitochondria lack base pairing rules',
    ],
    correctIndex: 0,
    explanation: 'Because DNA strands are antiparallel and DNA polymerase synthesizes strictly 5′ → 3′, the lagging strand builds discontinuously away from the fork.',
  },
  {
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Physics',
    prompt: 'In thermodynamic efficiency, what limits the maximum possible efficiency of a Carnot heat engine between TH and TC (in Kelvin)?',
    options: ['1 − (TC / TH)', 'TH / TC', '(TH + TC) / 2', '1 − (TH / TC)'],
    correctIndex: 0,
    explanation: 'Carnot’s theorem proves ideal reversible efficiency is η = 1 − TC/TH with temperatures in Kelvin.',
  },
  {
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Computer Science',
    prompt: 'Why is HTTPS traffic protected against passive eavesdropping even on public networks?',
    options: [
      'HTML automatically scrambles text',
      'TLS encrypts application data with negotiated session keys verified via certificates',
      'DNS hides IP addresses from routers',
      'Cookies delete packets after 1 second',
    ],
    correctIndex: 1,
    explanation: 'TLS authenticates the server with X.509 certificates and establishes authenticated symmetric session encryption.',
  },
  // Additional subject-complete coverage (Easy / Medium / Hard across all selectable subjects)
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Science',
    prompt: 'Why does a metal spoon feel colder than a wooden spoon at the same room temperature?',
    options: [
      'Metal always creates cold energy',
      'Metal conducts heat away from your hand much faster than wood',
      'Wood generates internal heat',
      'Air cannot touch metal surfaces',
    ],
    correctIndex: 1,
    explanation: 'Metals have high thermal conductivity, rapidly drawing heat from warmer skin compared to insulating wood.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Science',
    prompt: 'Which atmospheric layer contains the ozone shield that absorbs most solar UV-B radiation?',
    options: ['Troposphere', 'Stratosphere', 'Mesosphere', 'Thermosphere'],
    correctIndex: 1,
    explanation: 'The ozone layer sits in the stratosphere (~15–35 km altitude) and absorbs energetic ultraviolet wavelengths.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'English',
    prompt: 'Which sentence correctly uses an apostrophe to show plural possession?',
    options: [
      "The warrior's shields were polished.",
      "The warriors' shields were polished.",
      'The warriors shield’s were polished.',
      "The warrior shields's were polished.",
    ],
    correctIndex: 1,
    explanation: 'For a regular plural noun ending in "s" ("warriors"), place the apostrophe after the "s".',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'English',
    prompt: 'What rhetorical device is used in "The wind whispered warnings across the coliseum stones"?',
    options: ['Personification', 'Oxymoron', 'Onomatopoeia', 'Synecdoche'],
    correctIndex: 0,
    explanation: 'Attributing human actions ("whispered warnings") to the wind is personification.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Geography',
    prompt: 'Why are monsoon winds seasonal across South Asia?',
    options: [
      'Ocean tides reverse Earth’s spin every six months',
      'Differential heating between landmass and ocean reverses pressure gradients seasonally',
      'Glaciers push air currents southward all year',
      'Earthquakes tilt mountain ranges in July',
    ],
    correctIndex: 1,
    explanation: 'Land heats and cools faster than oceans, reversing wind flow between summer sea-to-land and winter land-to-sea.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Geography',
    prompt: 'At a convergent oceanic-continental tectonic boundary, which process commonly forms deep trenches and volcanic arcs?',
    options: ['Subduction', 'Seafloor spreading', 'Transform faulting', 'Glacial plucking'],
    correctIndex: 0,
    explanation: 'Denser oceanic lithosphere subducts beneath lighter continental crust, creating trenches and arc volcanism.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'History',
    prompt: 'What was a major economic effect of the Silk Road connecting East Asia, India, Persia, and the Mediterranean?',
    options: [
      'Complete halt of maritime shipping',
      'Exchange of silk, spices, paper, astronomy, and cultural traditions across Eurasia',
      'Elimination of all metallic coinage',
      'Isolation of port cities from inland towns',
    ],
    correctIndex: 1,
    explanation: 'Overland and linked maritime trade corridors carried goods, technologies like papermaking, and scholarly ideas.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Physics',
    prompt: 'Which SI unit is used to measure force?',
    options: ['Joule', 'Newton', 'Watt', 'Pascal'],
    correctIndex: 1,
    explanation: 'Force is measured in newtons (N), where 1 N = 1 kg·m/s².',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Chemistry',
    prompt: 'Which subatomic particle carries a negative electric charge?',
    options: ['Proton', 'Neutron', 'Electron', 'Nucleon'],
    correctIndex: 2,
    explanation: 'Electrons carry a −1 elementary charge, whereas protons are +1 and neutrons are neutral.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Biology',
    prompt: 'Which body system transports oxygen-rich blood from the heart to tissues?',
    options: ['Digestive system', 'Circulatory system', 'Skeletal system', 'Excretory system'],
    correctIndex: 1,
    explanation: 'The circulatory system uses the heart and blood vessels to deliver oxygen and nutrients throughout the body.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'General',
    prompt: 'Which habit best strengthens long-term memory when preparing for exams?',
    options: [
      'Re-reading a page once without testing recall',
      'Spaced active recall with short self-quizzes over several days',
      'Skipping sleep the night before',
      'Memorizing only headings without examples',
    ],
    correctIndex: 1,
    explanation: 'Spaced active recall forces your brain to retrieve concepts repeatedly, building durable memory pathways.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'General',
    prompt: 'When reading an unfamiliar chart or graph in an exam, what should you inspect first?',
    options: [
      'Only the brightest color',
      'The title, axis labels, units, and scale intervals',
      'The last number in the legend alone',
      'The page margin',
    ],
    correctIndex: 1,
    explanation: 'Checking the title, axes, units, and scale prevents misreading trends or distorted visual proportions.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'General',
    prompt: 'In scientific and historical reasoning, what distinguishes a strong argument from an unsupported claim?',
    options: [
      'Repeating a conclusion in louder words',
      'Verified evidence, clear causal logic, and consideration of counterexamples',
      'Relying only on an unverified rumor',
      'Ignoring contradictory measurements',
    ],
    correctIndex: 1,
    explanation: 'Sound reasoning anchors claims in verifiable evidence, explicit logic, and honest evaluation of alternatives.',
  },
];

// --- Function 11: Lucky Royale Catalog (Predetermined, Deterministic, Zero Gambling) ---
export const ROYALE_FEATURED_REWARD = {
  id: 'royale_grand_crown',
  tierNumber: 5,
  name: 'Imperial Vidya Seal',
  categoryLabel: 'Featured Milestone Crest',
  description:
    'Signature gold-and-obsidian Vault crest awarded deterministically upon reaching Claim Tier 5 through real learning milestones.',
  coinBonus: 40,
  cosmeticItemId: 'shop-prof-royale-seal',
  accentHex: '#F5C451',
};

export const ROYALE_REWARD_TRACK: RoyaleRewardItem[] = [
  {
    id: 'royale_01',
    tierNumber: 1,
    name: 'Scholar’s Starter Vault',
    categoryLabel: 'Guaranteed Coin Chest',
    description: 'Guaranteed virtual coins celebrating your first milestone claim.',
    coinBonus: 15,
    rarity: 'Rare',
    accentHex: '#38BDF8',
  },
  {
    id: 'royale_02',
    tierNumber: 2,
    name: 'Gilded Folio Crest',
    categoryLabel: 'Profile Frame Unlock',
    description: 'Unlocks the Gilded Folio profile border ornament + 15 coins.',
    coinBonus: 15,
    cosmeticItemId: 'shop-prof-gilded-frame',
    rarity: 'Rare',
    accentHex: '#F59E0B',
  },
  {
    id: 'royale_03',
    tierNumber: 3,
    name: 'Golden Petal Ripple',
    categoryLabel: 'Arena Strike Aura',
    description: 'Equippable non-combat golden petal effect for Fight Arena strikes + 15 coins.',
    coinBonus: 15,
    cosmeticItemId: 'shop-arena-petal-burst',
    rarity: 'Epic',
    accentHex: '#A855F7',
  },
  {
    id: 'royale_04',
    tierNumber: 4,
    name: 'Saffron Halo Reserve',
    categoryLabel: 'Character Aura Unlock',
    description: 'Decorative warm saffron halo ring around your hero cards + 20 coins.',
    coinBonus: 20,
    cosmeticItemId: 'shop-hero-saffron-halo',
    rarity: 'Epic',
    accentHex: '#F97316',
  },
  {
    id: 'royale_05',
    tierNumber: 5,
    name: 'Imperial Vidya Seal',
    categoryLabel: 'Featured Royale Crest',
    description: 'Prestigious Royale Vault emblem and title decoration + 40 coins.',
    coinBonus: 40,
    cosmeticItemId: 'shop-prof-royale-seal',
    rarity: 'Legendary',
    accentHex: '#F5C451',
    featured: true,
  },
  {
    id: 'royale_06',
    tierNumber: 6,
    name: 'Emerald Laurel Border',
    categoryLabel: 'Achievement Frame Unlock',
    description: 'Ornate laurel rim for your Achievements showcase + 20 coins.',
    coinBonus: 20,
    cosmeticItemId: 'shop-ach-emerald-laurel',
    rarity: 'Rare',
    accentHex: '#10B981',
  },
  {
    id: 'royale_07',
    tierNumber: 7,
    name: 'Astrolabe Keepsake',
    categoryLabel: 'Study Desk Treasure',
    description: 'Brass celestial astrolabe keepsake for your scholarly shelf + 25 coins.',
    coinBonus: 25,
    cosmeticItemId: 'shop-learn-astrolabe',
    rarity: 'Epic',
    accentHex: '#3B82F6',
  },
  {
    id: 'royale_08',
    tierNumber: 8,
    name: 'Royal Observatory Tint',
    categoryLabel: 'Backdrop Accent Unlock',
    description: 'Deep starlit observatory accent banner + 25 coins.',
    coinBonus: 25,
    cosmeticItemId: 'shop-theme-observatory',
    rarity: 'Epic',
    accentHex: '#6366F1',
  },
  {
    id: 'royale_09',
    tierNumber: 9,
    name: 'Astral Ripple Cascade',
    categoryLabel: 'Arena Visual Effect',
    description: 'Cerulean wave aura on correct Fight Arena answers + 30 coins.',
    coinBonus: 30,
    cosmeticItemId: 'shop-arena-astral-ripple',
    rarity: 'Epic',
    accentHex: '#0EA5E9',
  },
  {
    id: 'royale_10',
    tierNumber: 10,
    name: 'Golden Sovereign Vault',
    categoryLabel: 'Milestone Grand Chest',
    description: 'Tier 10 predetermined grand milestone bonus of 60 coins + Sovereign Emblem.',
    coinBonus: 60,
    cosmeticItemId: 'shop-ach-royal-wax',
    rarity: 'Legendary',
    accentHex: '#F5C451',
    featured: true,
  },
];

export function getPredeterminedRoyaleItem(tierIndexZeroBased: number): RoyaleRewardItem {
  if (tierIndexZeroBased < ROYALE_REWARD_TRACK.length) {
    return ROYALE_REWARD_TRACK[tierIndexZeroBased];
  }
  const tierNumber = tierIndexZeroBased + 1;
  const isMilestone = tierNumber % 5 === 0;
  return {
    id: `royale_tier_${String(tierNumber).padStart(2, '0')}`,
    tierNumber,
    name: isMilestone ? `Royale Milestone Reserve #${tierNumber}` : `Scholar Vault Chest #${tierNumber}`,
    categoryLabel: 'Guaranteed Coin Reserve',
    description: 'Predetermined coin reserve earned strictly from verified Bot_ brain milestones.',
    coinBonus: isMilestone ? 45 : 25,
    rarity: isMilestone ? 'Legendary' : 'Epic',
    accentHex: isMilestone ? '#F5C451' : '#38BDF8',
    featured: isMilestone,
  };
}

// --- Function 12: Virtual Shop Catalog (6 Categories, Cosmetic Only, Zero Gameplay Advantage) ---
export const SHOP_CATEGORY_LABELS: Record<ShopCategory, string> = {
  character_cosmetics: 'Character Cosmetics',
  profile_customisation: 'Profile Customisation',
  arena_effects: 'Arena Visual Effects',
  backgrounds_themes: 'Backgrounds & Themes',
  achievement_decorations: 'Achievement Decorations',
  learning_rewards: 'Virtual Learning Rewards',
};

export const SHOP_CATALOG: ShopItemDefinition[] = [
  // 1. Character Cosmetics
  {
    id: 'shop-hero-saffron-halo',
    name: 'Saffron Halo Sheen',
    category: 'character_cosmetics',
    slot: 'heroAuraTheme',
    price: 35,
    rarity: 'Rare',
    accentHex: '#F59E0B',
    description: 'Adds a warm saffron-gold rim highlight around your selected hero portrait. Zero HP or ability boost.',
    previewTag: 'Cosmetic Hero Aura',
  },
  {
    id: 'shop-hero-starlight-glaze',
    name: 'Starlight Crest Glaze',
    category: 'character_cosmetics',
    slot: 'heroAuraTheme',
    price: 55,
    rarity: 'Epic',
    accentHex: '#38BDF8',
    description: 'Frames your hero display card in celestial azure shimmer. Purely visual keepsake.',
    previewTag: 'Cosmetic Hero Aura',
  },
  {
    id: 'shop-hero-lotus-mist',
    name: 'Celestial Lotus Mist',
    category: 'character_cosmetics',
    slot: 'heroAuraTheme',
    price: 85,
    rarity: 'Legendary',
    accentHex: '#EC4899',
    description: 'Soft rose-gold lotus radiance circling your hero roster card. HP remains exactly 200.',
    previewTag: 'Legendary Aura Frame',
  },

  // 2. Profile Customisation
  {
    id: 'shop-prof-gilded-frame',
    name: 'Gilded Folio Border',
    category: 'profile_customisation',
    slot: 'profileFrame',
    price: 30,
    rarity: 'Rare',
    accentHex: '#D97706',
    description: 'Double brass-ink ornamental border framing your Scholar badge on Profile & Header.',
    previewTag: 'Profile Border',
  },
  {
    id: 'shop-prof-vidya-title',
    name: 'Title: Vidya Ratna',
    category: 'profile_customisation',
    slot: 'profileTitle',
    price: 45,
    rarity: 'Epic',
    accentHex: '#7C3AED',
    description: 'Displays the classic "Vidya Ratna" ("Gem of Knowledge") scholar title beside your name.',
    previewTag: 'Scholar Title',
  },
  {
    id: 'shop-prof-royale-seal',
    name: 'Imperial Vidya Seal',
    category: 'profile_customisation',
    slot: 'profileTitle',
    price: 95,
    rarity: 'Legendary',
    accentHex: '#F5C451',
    description: 'Distinguished gold crest badge shown next to your student profile.',
    previewTag: 'Royal Scholar Title',
  },

  // 3. Arena Visual Effects
  {
    id: 'shop-arena-petal-burst',
    name: 'Golden Petal Burst',
    category: 'arena_effects',
    slot: 'arenaEffect',
    price: 40,
    rarity: 'Rare',
    accentHex: '#F59E0B',
    description: 'Non-graphic golden petal shimmer shown when answering correctly in Fight Arena. Zero damage boost.',
    previewTag: 'Cosmetic Strike FX',
  },
  {
    id: 'shop-arena-astral-ripple',
    name: 'Azure Astral Ripple',
    category: 'arena_effects',
    slot: 'arenaEffect',
    price: 60,
    rarity: 'Epic',
    accentHex: '#0EA5E9',
    description: 'Radiant sky-blue pulse ring illuminating your hero card on correct Arena answers.',
    previewTag: 'Cosmetic Strike FX',
  },
  {
    id: 'shop-arena-ember-arc',
    name: 'Surya Ember Arc',
    category: 'arena_effects',
    slot: 'arenaEffect',
    price: 80,
    rarity: 'Legendary',
    accentHex: '#EF4444',
    description: 'Fiery sunlit arc glow around Arena battle log victories. Purely visual celebration.',
    previewTag: 'Cosmetic Strike FX',
  },

  // 4. Backgrounds & Themes
  {
    id: 'shop-theme-parchment',
    name: 'Warm Parchment Study',
    category: 'backgrounds_themes',
    slot: 'dashboardTheme',
    price: 25,
    rarity: 'Rare',
    accentHex: '#D97706',
    description: 'Classic ivory-parchment banner trim applied to your Achievements & Profile header.',
    previewTag: 'Theme Accent',
  },
  {
    id: 'shop-theme-observatory',
    name: 'Royal Observatory Indigo',
    category: 'backgrounds_themes',
    slot: 'dashboardTheme',
    price: 55,
    rarity: 'Epic',
    accentHex: '#4F46E5',
    description: 'Midnight indigo star-chart header styling across your Scholar Showcase.',
    previewTag: 'Theme Accent',
  },
  {
    id: 'shop-theme-temple-gold',
    name: 'Temple Courtyard Gold',
    category: 'backgrounds_themes',
    slot: 'dashboardTheme',
    price: 90,
    rarity: 'Legendary',
    accentHex: '#B45309',
    description: 'Carved sandstone & gold heritage trim for your scholar profile card.',
    previewTag: 'Theme Accent',
  },

  // 5. Achievement Display Decorations
  {
    id: 'shop-ach-emerald-laurel',
    name: 'Emerald Laurel Trim',
    category: 'achievement_decorations',
    slot: 'achievementFrame',
    price: 35,
    rarity: 'Rare',
    accentHex: '#10B981',
    description: 'Surrounds completed cards in the Achievements Hall with crisp emerald laurels.',
    previewTag: 'Trophy Case Frame',
  },
  {
    id: 'shop-ach-brass-plaque',
    name: 'Engraved Brass Plaque',
    category: 'achievement_decorations',
    slot: 'achievementFrame',
    price: 50,
    rarity: 'Epic',
    accentHex: '#D97706',
    description: 'Adds classic museum brass nameplate highlights to your trophy shelf.',
    previewTag: 'Trophy Case Frame',
  },
  {
    id: 'shop-ach-royal-wax',
    name: 'Royal Wax Seal Crest',
    category: 'achievement_decorations',
    slot: 'achievementFrame',
    price: 85,
    rarity: 'Legendary',
    accentHex: '#DC2626',
    description: 'Crimson & gold wax crest stamp marking your highest Bot_ brain accomplishments.',
    previewTag: 'Trophy Case Frame',
  },

  // 6. Other Virtual Learning Rewards
  {
    id: 'shop-learn-astrolabe',
    name: 'Brass Astrolabe Keepsake',
    category: 'learning_rewards',
    slot: 'studyKeepsake',
    price: 40,
    rarity: 'Rare',
    accentHex: '#0284C7',
    description: 'Collectible observatory astrolabe displayed on your Scholar Keepsake Shelf.',
    previewTag: 'Study Keepsake',
  },
  {
    id: 'shop-learn-palm-scroll',
    name: 'Ancient Palm-Leaf Scroll',
    category: 'learning_rewards',
    slot: 'studyKeepsake',
    price: 65,
    rarity: 'Epic',
    accentHex: '#B45309',
    description: 'Traditional manuscript keepsake honoring curious lifelong reading.',
    previewTag: 'Study Keepsake',
  },
  {
    id: 'shop-learn-golden-abacus',
    name: 'Golden Abacus Token',
    category: 'learning_rewards',
    slot: 'studyKeepsake',
    price: 90,
    rarity: 'Legendary',
    accentHex: '#EAB308',
    description: 'Gleaming ceremonial abacus trophy recognizing mathematical & logical dedication.',
    previewTag: 'Study Keepsake',
  },
];

export const SHOP_ITEM_BY_ID: Record<string, ShopItemDefinition> = Object.fromEntries(
  SHOP_CATALOG.map((item) => [item.id, item]),
);

// --- Function 13: Achievements Catalog (All 8 Required Categories) ---
export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  learning: 'Learning',
  study_time: 'Study Time',
  challenges: 'Daily & Weekly Challenges',
  xp_levels: 'XP & Level Milestones',
  character_collection: 'Character Collection',
  character_evolution: 'Character Evolution',
  fight_arena: 'Fight Arena',
  consistency_streak: 'Consistency & Streak',
};

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // 1. Learning
  {
    id: 'ach_learn_first_spark',
    category: 'learning',
    title: 'First Curiosity Spark',
    description: 'Ask your first verified question to the AI Tutor or study a material.',
    requirementText: 'Complete 1 AI Tutor or study-material interaction',
    target: 1,
    metricKey: 'tutorAndMaterialCount',
    coinReward: 15,
    badgeLabel: 'Curious Mind',
    iconKey: 'sparkles',
  },
  {
    id: 'ach_learn_quiz_graduate',
    category: 'learning',
    title: 'Quiz Graduate',
    description: 'Finish graded practice or daily challenge quizzes to test recall.',
    requirementText: 'Complete 3 graded quizzes',
    target: 3,
    metricKey: 'quizzesCompletedCount',
    coinReward: 30,
    badgeLabel: 'Quiz Pro',
    iconKey: 'check',
  },
  {
    id: 'ach_learn_topic_collector',
    category: 'learning',
    title: 'Concept Collector',
    description: 'Mark full learning topics complete after mastering key ideas.',
    requirementText: 'Complete 5 learning topics',
    target: 5,
    metricKey: 'topicsCompletedCount',
    coinReward: 40,
    badgeLabel: 'Concept Master',
    iconKey: 'book',
  },

  // 2. Study-time
  {
    id: 'ach_time_quarter_hour',
    category: 'study_time',
    title: 'Focused Quarter-Hour',
    description: 'Log 15 minutes of verified active learning time.',
    requirementText: 'Accumulate 15 minutes of verified study time',
    target: 15,
    metricKey: 'studyMinutes',
    coinReward: 20,
    badgeLabel: 'Steady Focus',
    iconKey: 'clock',
  },
  {
    id: 'ach_time_dedicated_hour',
    category: 'study_time',
    title: 'Dedicated Study Hour',
    description: 'Reach a full 60 minutes of verified active learning sessions.',
    requirementText: 'Accumulate 60 minutes of verified study time',
    target: 60,
    metricKey: 'studyMinutes',
    coinReward: 45,
    badgeLabel: 'Deep Reader',
    iconKey: 'clock',
  },
  {
    id: 'ach_time_five_hours',
    category: 'study_time',
    title: 'Scholarly Marathon',
    description: 'Sustain 5 hours (300 minutes) of genuine study across sessions.',
    requirementText: 'Accumulate 300 minutes of verified study time',
    target: 300,
    metricKey: 'studyMinutes',
    coinReward: 90,
    badgeLabel: 'Enduring Scholar',
    iconKey: 'flame',
  },

  // 3. Daily & weekly challenges
  {
    id: 'ach_chal_first',
    category: 'challenges',
    title: 'Challenge Starter',
    description: 'Complete and claim your first Daily or Subject Challenge.',
    requirementText: 'Complete 1 learning challenge',
    target: 1,
    metricKey: 'challengesCompletedCount',
    coinReward: 20,
    badgeLabel: 'Challenger',
    iconKey: 'target',
  },
  {
    id: 'ach_chal_five',
    category: 'challenges',
    title: 'Habit Builder',
    description: 'Stay sharp by finishing five verified Learning Challenges.',
    requirementText: 'Complete 5 learning challenges',
    target: 5,
    metricKey: 'challengesCompletedCount',
    coinReward: 50,
    badgeLabel: 'Mission Keeper',
    iconKey: 'target',
  },
  {
    id: 'ach_chal_weekly',
    category: 'challenges',
    title: 'Weekly Goal Champion',
    description: 'Complete and claim an official Weekly Learning Goal.',
    requirementText: 'Claim 1 Weekly Learning Goal',
    target: 1,
    metricKey: 'weeklyGoalsClaimedCount',
    coinReward: 45,
    badgeLabel: 'Weekly Star',
    iconKey: 'trophy',
  },

  // 4. XP & level milestones
  {
    id: 'ach_lvl_apprentice',
    category: 'xp_levels',
    title: 'Level 2 Apprentice',
    description: 'Meet both XP and study-time gates to advance beyond Level 1.',
    requirementText: 'Reach Student Level 2',
    target: 2,
    metricKey: 'studentLevel',
    coinReward: 25,
    badgeLabel: 'Level 2 Scholar',
    iconKey: 'award',
  },
  {
    id: 'ach_lvl_rising',
    category: 'xp_levels',
    title: 'Level 5 Rising Star',
    description: 'Demonstrate consistent knowledge growth to reach Level 5.',
    requirementText: 'Reach Student Level 5',
    target: 5,
    metricKey: 'studentLevel',
    coinReward: 60,
    badgeLabel: 'Level 5 Star',
    iconKey: 'award',
  },
  {
    id: 'ach_lvl_master_xp',
    category: 'xp_levels',
    title: 'Master Scholar (3,600 XP)',
    description: 'Reach Level 10 and build a permanent foundation of learning XP.',
    requirementText: 'Reach Student Level 10',
    target: 10,
    metricKey: 'studentLevel',
    coinReward: 120,
    badgeLabel: 'Level 10 Vanguard',
    iconKey: 'star',
  },

  // 5. Character collection
  {
    id: 'ach_char_ally',
    category: 'character_collection',
    title: 'First Hero Ally',
    description: 'Expand your roster beyond Bhima by unlocking a second playable hero.',
    requirementText: 'Unlock 2 playable characters',
    target: 2,
    metricKey: 'unlockedHeroesCount',
    coinReward: 25,
    badgeLabel: 'Hero Ally',
    iconKey: 'shield',
  },
  {
    id: 'ach_char_council',
    category: 'character_collection',
    title: 'Council of Five Legends',
    description: 'Recruit half of the playable Mahabharata & Ramayana roster.',
    requirementText: 'Unlock 5 playable characters',
    target: 5,
    metricKey: 'unlockedHeroesCount',
    coinReward: 75,
    badgeLabel: 'Grand Collector',
    iconKey: 'shield',
  },

  // 6. Character evolution
  {
    id: 'ach_evo_awakened',
    category: 'character_evolution',
    title: 'Awakened Shrine Bond',
    description: 'Evolve any unlocked hero to Stage 2 (Awakened Form).',
    requirementText: 'Perform 1 hero evolution',
    target: 1,
    metricKey: 'evolutionsCount',
    coinReward: 35,
    badgeLabel: 'Awakened Guide',
    iconKey: 'sparkles',
  },
  {
    id: 'ach_evo_ascended',
    category: 'character_evolution',
    title: 'Ascended Temple Mastery',
    description: 'Guide a hero all the way to Stage 3 (Ascended Form).',
    requirementText: 'Evolve any hero to Stage 3',
    target: 1,
    metricKey: 'ascendedHeroesCount',
    coinReward: 85,
    badgeLabel: 'Ascended Keeper',
    iconKey: 'crown',
  },

  // 7. Fight Arena
  {
    id: 'ach_arena_debut',
    category: 'fight_arena',
    title: 'Arena Sparring Debut',
    description: 'Complete your first educational knowledge battle in Fight Arena.',
    requirementText: 'Complete 1 Fight Arena match',
    target: 1,
    metricKey: 'arenaBattlesCount',
    coinReward: 20,
    badgeLabel: 'Arena Initiate',
    iconKey: 'swords',
  },
  {
    id: 'ach_arena_victor',
    category: 'fight_arena',
    title: 'Tactical Arena Victor',
    description: 'Out-think AI Sparring Guardians to claim three Arena victories.',
    requirementText: 'Win 3 Fight Arena battles',
    target: 3,
    metricKey: 'arenaWinsCount',
    coinReward: 45,
    badgeLabel: 'Arena Victor',
    iconKey: 'trophy',
  },

  // 8. Consistency & study streak
  {
    id: 'ach_streak_two',
    category: 'consistency_streak',
    title: 'Two-Day Learning Rhythm',
    description: 'Return on consecutive UTC days to build an active learning streak.',
    requirementText: 'Reach a 2-day learning streak (longest or current)',
    target: 2,
    metricKey: 'longestStreakDays',
    coinReward: 25,
    badgeLabel: 'Rhythm Keeper',
    iconKey: 'flame',
  },
  {
    id: 'ach_streak_seven',
    category: 'consistency_streak',
    title: 'Week of Wisdom',
    description: 'Maintain seven consecutive days of verified learning habits.',
    requirementText: 'Reach a 7-day learning streak (longest or current)',
    target: 7,
    metricKey: 'longestStreakDays',
    coinReward: 100,
    badgeLabel: '7-Day Sage',
    iconKey: 'flame',
  },
];
