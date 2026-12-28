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
    basicName: 'Arrow Attack',
    basicHindiName: 'शर प्रहार',
    basicSummary: 'Disciplined Kodanda arrow draw, release, and crisp follow-through.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Kodanda Shot', hindiName: 'कोदण्ड बाण', summary: 'Power-drawn sacred bow shot launched with unwavering focus.', vfx: 'arrow'},
      {name: 'Purple Divine Arrow', hindiName: 'दिव्य नीललोहित बाण', summary: 'Superpower violet arrow charged with deep purple cosmic radiance.', vfx: 'lotus'},
      {name: 'Multi-Arrow Attack', hindiName: 'सहस्र शर प्रहार', summary: 'Fanned barrage of luminous purple arrows launched together toward the opponent.', vfx: 'lotus'},
      {name: 'Cosmic Destruction', hindiName: 'ब्रह्माण्ड संहार', summary: 'Ultimate dark-violet celestial pillar and ground shockwave surge.', vfx: 'lotus'},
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
      {name: 'Strength', hindiName: 'बल प्रहार', summary: 'Decisive dark-golden Gada strike shaking the stone floor.', vfx: 'slash'},
      {name: 'Gada Yuddha', hindiName: 'गदा युद्ध', summary: 'Heavy golden mace arc built on sheer balance and power.', vfx: 'slash'},
      {name: 'Meteor Smash', hindiName: 'उल्का प्रहार', summary: 'Overhead Gada smash summoning a dark-golden meteor blast over the opponent.', vfx: 'flame'},
      {name: 'Thunder Attack', hindiName: 'वज्र प्रहार', summary: 'Sky-charged Gada channeling jagged lightning bolts into the enemy.', vfx: 'flame'},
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
  duryodhana: {
    basicName: 'Gada Strike',
    basicHindiName: 'गदा प्रहार',
    basicSummary: 'Heavy iron mace strike shattering defense.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Gada Smash', hindiName: 'गदा प्रहार', summary: 'Heavy iron mace strike shattering defense.', vfx: 'slash'},
      {name: 'Iron Resolve', hindiName: 'लोह संकल्प', summary: 'Unyielding armor aura absorbing incoming impact.', vfx: 'gale'},
      {name: 'Kuru Might', hindiName: 'कुरु बल', summary: 'Overwhelming shoulder charge across the arena.', vfx: 'flame'},
      {name: 'Vajra Stance', hindiName: 'वज्र मुद्रा', summary: 'Impenetrable martial posture testing opponents.', vfx: 'lotus'},
    ],
  },
  yudhishthira: {
    basicName: 'Spear Thrust',
    basicHindiName: 'सत्य शूल',
    basicSummary: 'Precise righteous thrust guided by unwavering integrity.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Spear of Truth', hindiName: 'सत्य शूल', summary: 'Precise righteous thrust guided by unwavering integrity.', vfx: 'arrow'},
      {name: 'Dharma Shield', hindiName: 'धर्म कवच', summary: 'Serene white-gold barrier repelling falsehood.', vfx: 'lotus'},
      {name: 'Calm Focus', hindiName: 'शांत चित्त', summary: 'Mental composure clearing away distractions.', vfx: 'water'},
      {name: 'Royal Decree', hindiName: 'राज आज्ञा', summary: 'Commanding tactical presence restoring balance.', vfx: 'lightning'},
    ],
  },
  indrajit: {
    basicName: 'Phantom Bolt',
    basicHindiName: 'मायवी बाण',
    basicSummary: 'Stealthy illusionary projectile striking unexpectedly.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Phantom Arrow', hindiName: 'मायवी बाण', summary: 'Stealthy illusionary projectile striking unexpectedly.', vfx: 'arrow'},
      {name: 'Nagapasha', hindiName: 'नागपाश', summary: 'Winding serpent snare binding opposing movement.', vfx: 'water'},
      {name: 'Invisibility', hindiName: 'अदृश्य रूप', summary: 'Shifting spectral veil confusing opponents.', vfx: 'lotus'},
      {name: 'Brahmanda Dart', hindiName: 'ब्रह्माण्ड प्रक्षेप', summary: 'Ultimate celestial projectile of dark phantom energy.', vfx: 'lightning'},
    ],
  },
  sugriva: {
    basicName: 'Solar Swipe',
    basicHindiName: 'सूर्य प्रहार',
    basicSummary: 'Blazing sun-gold strike carrying forest momentum.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Solar Sweep', hindiName: 'सूर्य प्रहार', summary: 'Blazing sun-gold strike carrying forest momentum.', vfx: 'flame'},
      {name: 'Vanara Leap', hindiName: 'वानर छलांग', summary: 'Acrobatically swift repositioning maneuver.', vfx: 'gale'},
      {name: 'Primal Roar', hindiName: 'सिंह गर्जन', summary: 'Inspiriting rally boosting combat focus.', vfx: 'lotus'},
      {name: 'Kishkindha Might', hindiName: 'किष्किंधा बल', summary: 'Combined earthy and solar strike.', vfx: 'lightning'},
    ],
  },
  angada: {
    basicName: 'Firm Strike',
    basicHindiName: 'अचल पैर',
    basicSummary: 'Unmovable stance that absorbs enemy impact.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Firm Foot', hindiName: 'अचल पैर', summary: 'Unmovable stance that absorbs enemy impact.', vfx: 'slash'},
      {name: 'Crushing Blow', hindiName: 'वज्र प्रहार', summary: 'Stone-shattering punch delivered with precision.', vfx: 'flame'},
      {name: 'Swift Charge', hindiName: 'वेगवान प्रहार', summary: 'Rapid forward thrust breaking defenses.', vfx: 'gale'},
      {name: 'Royal Valour', hindiName: 'राज शौर्य', summary: 'Courageous surge inspiring renewed stamina.', vfx: 'lotus'},
    ],
  },
  parashurama: {
    basicName: 'Axe Swing',
    basicHindiName: 'परशु प्रहार',
    basicSummary: 'Devastating celestial axe swing forged in penance.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Parashu Axe', hindiName: 'परशु प्रहार', summary: 'Devastating celestial axe swing forged in penance.', vfx: 'slash'},
      {name: 'Shiva Boon', hindiName: 'शिव वरदान', summary: 'Radiant crescent energy wave sweeping opponents.', vfx: 'lotus'},
      {name: 'Axe Throw', hindiName: 'परशु प्रक्षेपण', summary: 'Returning thrown axe cutting through distance.', vfx: 'flame'},
      {name: 'Brahmarshi Wrath', hindiName: 'ब्रह्मर्षि क्रोध', summary: 'Ultimate divine sage fury shaking the heavens.', vfx: 'lightning'},
    ],
  },
  dronacharya: {
    basicName: 'Guru Arrow',
    basicHindiName: 'गुरु शर',
    basicSummary: 'Flawless instructional arrow strike hitting weak points.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Guru Volley', hindiName: 'गुरु शर', summary: 'Flawless instructional arrow strike hitting weak points.', vfx: 'arrow'},
      {name: 'Tactical Insight', hindiName: 'रणनीति ज्ञान', summary: 'Analytical maneuver reducing incoming damage.', vfx: 'lotus'},
      {name: 'Astra Mastery', hindiName: 'अस्त्र कौशल', summary: 'Advanced projectile skill honed through decades.', vfx: 'flame'},
      {name: 'Preceptor Command', hindiName: 'आचार्य आदेश', summary: 'Commanding discipline strike stunning opponents.', vfx: 'lightning'},
    ],
  },
  kumbhakarna: {
    basicName: 'Titan Slam',
    basicHindiName: 'महाकाय प्रहार',
    basicSummary: 'Massive earth-shaking blow creating shockwaves.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Titanic Slam', hindiName: 'महाकाय प्रहार', summary: 'Massive earth-shaking blow creating shockwaves.', vfx: 'slash'},
      {name: 'Colossal Fortitude', hindiName: 'वज्र शरीर', summary: 'Impenetrable endurance absorbing heavy strikes.', vfx: 'gale'},
      {name: 'Awakening Surge', hindiName: 'जागरण शक्ति', summary: 'Explosive burst of tremendous physical energy.', vfx: 'flame'},
      {name: 'Mountain Crush', hindiName: 'पर्वत भेदन', summary: 'Ultimate titanic blow cracking the arena ground.', vfx: 'lightning'},
    ],
  },
  jatayu: {
    basicName: 'Talon Strike',
    basicHindiName: 'गगन प्रहार',
    basicSummary: 'Swift aerial dive strike with razor talons.',
    basicVfx: 'slash',
    abilitiesMeta: [
      {name: 'Sky Talon', hindiName: 'गगन प्रहार', summary: 'Swift aerial dive strike with razor talons.', vfx: 'slash'},
      {name: 'Wing Gale', hindiName: 'पंख आंधी', summary: 'Powerful gust pushing back attackers.', vfx: 'gale'},
      {name: 'Noble Sacrifice', hindiName: 'वीर बलिदान', summary: 'Unyielding resolve hardening defense.', vfx: 'lotus'},
      {name: 'Celestial Flight', hindiName: 'दिव्य उड़ान', summary: 'Soaring aerial maneuver avoiding damage.', vfx: 'lightning'},
    ],
  },
  vibhishana: {
    basicName: 'Righteous Ray',
    basicHindiName: 'धर्म ढाल',
    basicSummary: 'Protective barrier of pure moral clarity.',
    basicVfx: 'arrow',
    abilitiesMeta: [
      {name: 'Righteous Shield', hindiName: 'धर्म ढाल', summary: 'Protective barrier of pure moral clarity.', vfx: 'lotus'},
      {name: 'Wisdom Ray', hindiName: 'विवेक बाण', summary: 'Focused projectile piercing confusion.', vfx: 'arrow'},
      {name: 'Truth Guidance', hindiName: 'सत्य पथ', summary: 'Calm tactical insight steadying posture.', vfx: 'water'},
      {name: 'Noble Counsel', hindiName: 'नीति प्रहार', summary: 'Principled strike restoring righteous balance.', vfx: 'lightning'},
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
  // --- MATHEMATICS ---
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
    subject: 'Mathematics',
    prompt: 'A rectangle has a length of 9 cm and a width of 4 cm. What is its perimeter?',
    options: ['13 cm', '26 cm', '36 cm', '18 cm'],
    correctIndex: 1,
    explanation: 'Perimeter of a rectangle equals 2 × (length + width) = 2 × (9 + 4) = 26 cm.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Mathematics',
    prompt: 'What is the sum of the three interior angles of any Euclidean triangle?',
    options: ['90°', '180°', '270°', '360°'],
    correctIndex: 1,
    explanation: 'In Euclidean geometry, the three interior angles of every triangle always add up to 180°.',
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
    subject: 'Mathematics',
    prompt: 'Solve for x in the linear equation 5x − 7 = 18.',
    options: ['x = 2', 'x = 5', 'x = 11', 'x = 25'],
    correctIndex: 1,
    explanation: 'Adding 7 to both sides gives 5x = 25, and dividing by 5 yields x = 5.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Mathematics',
    prompt: 'If a study group has 12 boys and 18 girls, what is the simplified ratio of boys to total students?',
    options: ['2:3', '2:5', '3:5', '3:2'],
    correctIndex: 1,
    explanation: 'Total students = 12 + 18 = 30. Dividing 12:30 by 6 gives 2:5.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Mathematics',
    prompt: 'For any invertible square matrix A, what does A · A⁻¹ equal?',
    options: ['Zero matrix O', 'Identity matrix I', 'Transpose Aᵀ', 'Determinant det(A)'],
    correctIndex: 1,
    explanation: 'By definition, multiplying a square matrix by its inverse yields the multiplicative identity matrix I.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Mathematics',
    prompt: 'When rolling two fair six-sided dice, what is the probability that the sum of their faces is 7?',
    options: ['1/12', '1/6', '1/9', '5/36'],
    correctIndex: 1,
    explanation: 'Six outcomes out of 36 sum to 7: (1,6),(2,5),(3,4),(4,3),(5,2),(6,1), so 6/36 = 1/6.',
  },

  // --- SCIENCE ---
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
    subject: 'Science',
    prompt: 'Which instrument measures air pressure in weather forecasting?',
    options: ['Thermometer', 'Barometer', 'Ammeter', 'Hygrometer'],
    correctIndex: 1,
    explanation: 'A barometer measures atmospheric pressure; falling pressure often signals approaching storms.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Science',
    prompt: 'What happens when the north poles of two bar magnets are brought close together?',
    options: ['They repel each other', 'They attract strongly', 'They melt', 'They lose all magnetism'],
    correctIndex: 0,
    explanation: 'Like magnetic poles (north-north or south-south) repel each other, while opposite poles attract.',
  },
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
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Science',
    prompt: 'Why do farmers often rotate leguminous crops like lentils or peas with wheat or rice?',
    options: [
      'Legumes block all sunlight from weeds',
      'Root nodules host nitrogen-fixing bacteria that naturally replenish soil nitrogen',
      'Legumes remove oxygen from deep aquifers',
      'Wheat turns into clay without peas',
    ],
    correctIndex: 1,
    explanation: 'Rhizobium bacteria in legume root nodules convert atmospheric nitrogen into soil nitrates usable by subsequent crops.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Science',
    prompt: 'Why can we see a lightning flash several seconds before hearing the thunder from the same storm?',
    options: [
      'Thunder happens several minutes after lightning forms',
      'Light travels roughly a million times faster through air than sound waves',
      'Clouds stop sound waves completely',
      'Human ears work slower than eyes by several seconds',
    ],
    correctIndex: 1,
    explanation: 'Light travels at ~300,000 km/s while sound in air travels at ~343 m/s, creating the delay over distance.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Science',
    prompt: 'Why does sprinkling salt onto icy roads help melt ice below 0°C?',
    options: [
      'Salt releases nuclear heat on contact',
      'Dissolved ions lower the freezing point of water (freezing-point depression)',
      'Salt turns solid water directly into oxygen',
      'Salt blocks all wind chill',
    ],
    correctIndex: 1,
    explanation: 'Solute ions disrupt water crystal formation, lowering the solution freezing temperature below 0°C.',
  },

  // --- PHYSICS ---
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
    subject: 'Physics',
    prompt: 'If an astronaut travels from Earth to the Moon, how do mass and weight compare?',
    options: [
      'Both become zero',
      'Mass stays the same while weight decreases due to weaker gravity',
      'Weight stays the same while mass increases',
      'Both triple on the Moon',
    ],
    correctIndex: 1,
    explanation: 'Mass measures amount of matter (invariant), while weight W = m·g scales with local gravitational field strength.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Physics',
    prompt: 'In specular reflection off a flat mirror, how does the angle of reflection compare to the angle of incidence?',
    options: [
      'It is always double',
      'It is equal to the angle of incidence',
      'It is always 90°',
      'It is half the angle of incidence',
    ],
    correctIndex: 1,
    explanation: 'By the law of reflection, the incident ray angle and reflected ray angle measured from the surface normal are equal.',
  },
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
    subject: 'Physics',
    prompt: 'By Ohm’s Law (V = I × R), what current flows through a 12 Ω resistor connected across a 24 V source?',
    options: ['0.5 A', '2 A', '12 A', '288 A'],
    correctIndex: 1,
    explanation: 'Rearranging V = I × R gives I = V / R = 24 V / 12 Ω = 2 A.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Physics',
    prompt: 'If a moving cart’s speed doubles while its mass stays constant, by what factor does its kinetic energy change?',
    options: ['Halves', 'Doubles', 'Quadruples (4×)', 'Stays identical'],
    correctIndex: 2,
    explanation: 'Kinetic energy is KE = ½mv², so doubling speed increases v² by 2² = 4 times.',
  },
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Physics',
    prompt: 'In thermodynamic efficiency, what limits the maximum possible efficiency of a Carnot heat engine between TH and TC (in Kelvin)?',
    options: ['1 − (TC / TH)', 'TH / TC', '(TH + TC) / 2', '1 − (TH / TC)'],
    correctIndex: 0,
    explanation: 'Carnot’s theorem proves ideal reversible efficiency is η = 1 − TC/TH with temperatures in Kelvin.',
  },
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Physics',
    prompt: 'Why does the pitch of an ambulance siren sound higher as it approaches a stationary listener and lower as it moves away?',
    options: [
      'Air temperature changes inside the siren',
      'The Doppler effect compresses wavefronts ahead of the moving source and stretches them behind',
      'Sound amplitude turns into voltage',
      'Wind flips the speaker polarity',
    ],
    correctIndex: 1,
    explanation: 'Source motion bunches emitted sound wavefronts toward the observer (higher frequency) and spaces them behind (lower frequency).',
  },

  // --- CHEMISTRY ---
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
    subject: 'Chemistry',
    prompt: 'What determines the atomic number (Z) that identifies a chemical element on the periodic table?',
    options: ['Number of protons in the nucleus', 'Total neutrons only', 'Outer shell electrons only', 'Atomic mass minus 10'],
    correctIndex: 0,
    explanation: 'Every atom of a given element has the same proton count in its nucleus, known as its atomic number Z.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Chemistry',
    prompt: 'When sodium reacts with chlorine to form table salt (NaCl), what type of bond forms between the oppositely charged ions?',
    options: ['Ionic bond', 'Metallic bond', 'Hydrogen bond', 'Peptide bond'],
    correctIndex: 0,
    explanation: 'Electron transfer creates Na⁺ and Cl⁻ ions held together by electrostatic attraction in an ionic bond.',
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
    subject: 'Chemistry',
    prompt: 'How does a catalyst speed up a chemical reaction without being consumed?',
    options: [
      'By raising temperature by 500°C automatically',
      'By providing an alternative reaction pathway with lower activation energy',
      'By changing product equilibrium constants',
      'By destroying reactants into plasma',
    ],
    correctIndex: 1,
    explanation: 'A catalyst lowers the activation energy barrier so a larger fraction of collisions successfully react.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Chemistry',
    prompt: 'Why do elements in Group 18 (noble gases like neon and argon) show very low chemical reactivity?',
    options: [
      'They lack any protons',
      'They possess completely filled valence electron shells',
      'They exist only inside metals',
      'Their nuclei repel covalent electrons',
    ],
    correctIndex: 1,
    explanation: 'Full valence shells give noble gases high stability and high ionization energy, minimizing tendency to bond.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Chemistry',
    prompt: 'According to Le Chatelier’s principle, what happens when pressure increases in the gas equilibrium N₂ + 3H₂ ⇌ 2NH₃?',
    options: [
      'Equilibrium shifts left toward 4 moles of gas',
      'Equilibrium shifts right toward 2 moles of NH₃ gas',
      'No gas concentrations change',
      'Ammonia freezes instantly',
    ],
    correctIndex: 1,
    explanation: 'Higher pressure favors the side with fewer gas molecules: 4 gas moles on the left shift toward 2 moles of NH₃ on the right.',
  },

  // --- BIOLOGY ---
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
    subject: 'Biology',
    prompt: 'Which green pigment in plant chloroplasts captures light energy for photosynthesis?',
    options: ['Hemoglobin', 'Chlorophyll', 'Melanin', 'Keratin'],
    correctIndex: 1,
    explanation: 'Chlorophyll absorbs red and blue light wavelengths in chloroplasts to drive photosynthesis.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Biology',
    prompt: 'Which type of blood cell helps defend the human body against bacteria and viruses?',
    options: ['Red blood cell', 'White blood cell (leukocyte)', 'Platelet fragment only', 'Adipose cell'],
    correctIndex: 1,
    explanation: 'White blood cells patrol blood and tissues to recognize, engulf, or neutralize invading pathogens.',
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
    subject: 'Biology',
    prompt: 'In vascular plants, what is the primary functional difference between xylem and phloem?',
    options: [
      'Xylem transports water and minerals upward, while phloem distributes dissolved sugars',
      'Phloem forms root bark while xylem stores sunlight',
      'Xylem carries oxygen from leaves only',
      'Both transport only starch downward',
    ],
    correctIndex: 0,
    explanation: 'Xylem vessels pull water and dissolved minerals from roots to shoots, while phloem moves photosynthetic sugars to growing or storage tissues.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Biology',
    prompt: 'How does meiosis differ from mitosis in sexually reproducing organisms?',
    options: [
      'Meiosis produces four genetically varied haploid gametes, whereas mitosis forms two identical somatic cells',
      'Mitosis halves chromosome count in every skin cell',
      'Meiosis occurs only in bacteria',
      'Mitosis merges two nuclei into one tetraploid cell',
    ],
    correctIndex: 0,
    explanation: 'Meiosis undergoes two divisions with crossing over to halve chromosome numbers into haploid sex cells.',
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
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Biology',
    prompt: 'Why does extreme fever or high acidity cause enzymes to lose catalytic activity?',
    options: [
      'Substrates turn into metals',
      'Heat or pH shifts disrupt weak bonds, denaturing the 3D active site shape',
      'Enzymes gain extra DNA',
      'ATP reverses into glucose',
    ],
    correctIndex: 1,
    explanation: 'Denaturation unfolds the enzyme’s specific tertiary structure so the active site can no longer bind its substrate.',
  },

  // --- COMPUTER SCIENCE ---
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
    subject: 'Computer Science',
    prompt: 'What is the decimal (base-10) equivalent of the 4-bit binary number 1010?',
    options: ['8', '10', '12', '14'],
    correctIndex: 1,
    explanation: '1×8 + 0×4 + 1×2 + 0×1 = 10 in base 10.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Computer Science',
    prompt: 'Why is a computer’s RAM called volatile memory compared to an SSD?',
    options: [
      'RAM retains data only while powered on and clears when powered off',
      'RAM stores files permanently for decades without electricity',
      'RAM connects directly to monitors only',
      'SSDs lose all bytes every second',
    ],
    correctIndex: 0,
    explanation: 'Dynamic RAM holds charge in capacitors that require continuous power, whereas SSD flash retains state without power.',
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
    subject: 'Computer Science',
    prompt: 'Why is a relational database PRIMARY KEY constrained to be unique and non-null?',
    options: [
      'So every row in a table can be unambiguously identified and joined via foreign keys',
      'To turn numbers into HTML strings',
      'To delete rows automatically every hour',
      'To bypass indexes during queries',
    ],
    correctIndex: 0,
    explanation: 'A unique non-null primary key guarantees reliable row identity and referential integrity across related tables.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Computer Science',
    prompt: 'What key difference separates TCP from UDP in network transport?',
    options: [
      'TCP provides ordered, acknowledged reliable delivery, while UDP is connectionless with lower overhead',
      'UDP encrypts all websites with certificates while TCP cannot carry text',
      'TCP works only over Wi-Fi and never over fiber cables',
      'UDP always retransmits lost packets twice before sending',
    ],
    correctIndex: 0,
    explanation: 'TCP tracks sequence numbers, ACKs, and retransmissions; UDP trades delivery guarantees for low-latency datagrams.',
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
  {
    tier: 'Advanced',
    difficulty: 'Hard',
    subject: 'Computer Science',
    prompt: 'What causes a hash collision in a hash table, and how does separate chaining resolve it?',
    options: [
      'Two distinct keys map to the same bucket index; chaining stores colliding entries in a per-bucket list or tree',
      'CPU voltage drops; chaining reboots the process',
      'Strings exceed 8 bits; chaining deletes duplicate characters',
      'A sorted array overflows; chaining sorts keys alphabetically',
    ],
    correctIndex: 0,
    explanation: 'Because the key space exceeds bucket count, different keys can hash to the same index; each bucket holds a linked structure for collisions.',
  },

  // --- GEOGRAPHY ---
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
    subject: 'Geography',
    prompt: 'Which imaginary line at 0° latitude divides Earth into the Northern and Southern Hemispheres?',
    options: ['Prime Meridian', 'Equator', 'Tropic of Capricorn', 'Arctic Circle'],
    correctIndex: 1,
    explanation: 'The Equator circles Earth halfway between the North and South Poles at 0° latitude.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'Geography',
    prompt: 'How does a river delta typically form where a river enters a calm sea or lake?',
    options: [
      'Slowing water drops suspended sediment over time to build branching land',
      'Ocean waves pull bedrock miles uphill',
      'Volcanoes freeze river water into granite',
      'Glaciers carve deep canyons beneath coral reefs',
    ],
    correctIndex: 0,
    explanation: 'When river velocity drops at the mouth, heavier silt and sand settle out, forming a fan-shaped alluvial delta.',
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
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Geography',
    prompt: 'Why does the leeward (downwind) side of a tall coastal mountain range often become an arid rain shadow?',
    options: [
      'Moist air rises, cools, and drops precipitation on the windward slope before descending dry and warm',
      'Mountains reflect all ocean moisture back into space',
      'Rivers flow backwards across peaks',
      'Leeward soil dissolves cloud droplets chemically',
    ],
    correctIndex: 0,
    explanation: 'Orographic uplift cools air on the windward slope causing rainfall; descending air on the leeward side warms adiabatically and dries out.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'Geography',
    prompt: 'How do warm ocean currents such as the Gulf Stream affect coastal climates at high latitudes?',
    options: [
      'They transport tropical thermal energy poleward, keeping coastal winters milder than inland regions',
      'They freeze harbors earlier each autumn',
      'They eliminate all atmospheric wind',
      'They lower sea surface temperatures by 20°C',
    ],
    correctIndex: 0,
    explanation: 'Poleward surface currents transfer stored heat to overlying winds, moderating Western European coastal winters.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'Geography',
    prompt: 'In which direction does the Coriolis effect deflect large-scale moving winds in the Northern Hemisphere?',
    options: [
      'To the right of their direction of motion',
      'To the left of their direction of motion',
      'Straight downward into ocean trenches',
      'Directly toward the North Pole without curving',
    ],
    correctIndex: 0,
    explanation: 'Earth’s rotation produces an apparent rightward deflection in the Northern Hemisphere and leftward in the Southern Hemisphere.',
  },

  // --- HISTORY ---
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
    subject: 'History',
    prompt: 'What urban planning features were hallmarks of Indus Valley cities like Mohenjo-daro and Harappa?',
    options: [
      'Grid-aligned streets, baked-brick drainage channels, and covered wells',
      'Floating wooden skyscrapers over lakes',
      'Steam-powered underground subways',
      'Iron suspension bridges across deserts',
    ],
    correctIndex: 0,
    explanation: 'Harappan cities featured remarkably standardized baked bricks, orthogonal street grids, and household wastewater drains.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'History',
    prompt: 'Why did Emperor Ashoka carve edicts onto stone pillars and rocks across the Mauryan Empire?',
    options: [
      'To communicate dharma, moral conduct, and public welfare policies directly in local scripts',
      'To mark gold mines hidden underwater',
      'To outlaw agriculture near rivers',
      'To replace spoken languages with silence',
    ],
    correctIndex: 0,
    explanation: 'Ashoka’s inscriptions in Prakrit (Brahmi/Kharosthi), Greek, and Aramaic promoted non-violence, tolerance, and civic welfare.',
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
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'History',
    prompt: 'What made ancient Nalanda Mahavihara renowned across Asia from the 5th to 12th centuries CE?',
    options: [
      'It functioned solely as a coastal shipyard',
      'It served as a major residential university attracting scholars from India, China, Korea, and Tibet',
      'It produced iron cannons for Rome',
      'It banned all written manuscripts',
    ],
    correctIndex: 1,
    explanation: 'Scholars such as Xuanzang documented Nalanda’s vast library and international teaching across logic, medicine, astronomy, and philosophy.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'History',
    prompt: 'How did the medieval Chola dynasty expand trade and cultural connections across Southeast Asia?',
    options: [
      'By building deep-ocean merchant fleets linking South Indian ports with Srivijaya and China',
      'By tunneling beneath the Himalayas',
      'By closing all coastal harbors permanently',
      'By trading only via desert camels',
    ],
    correctIndex: 0,
    explanation: 'Chola naval strength and merchant guilds like Ayyavole-500 facilitated vibrant maritime commerce across the Bay of Bengal and Malacca Strait.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'History',
    prompt: 'How did the 15th-century European movable-type printing press accelerate historical change?',
    options: [
      'It eliminated spoken dialects immediately',
      'It dramatically lowered book costs, boosting literacy and rapid sharing of scientific and civic ideas',
      'It restricted manuscripts to royal palaces',
      'It ended long-distance navigation',
    ],
    correctIndex: 1,
    explanation: 'Mass-reproducible printed texts standardized knowledge, accelerated the Renaissance and Scientific Revolution, and widened literacy.',
  },

  // --- ENGLISH ---
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'English',
    prompt: 'In the sentence "Arjuna aimed the shining bow carefully," what part of speech is "carefully"?',
    options: ['Noun', 'Adjective', 'Adverb', 'Preposition'],
    correctIndex: 2,
    explanation: '"Carefully" modifies the verb "aimed," telling how the action was performed, so it is an adverb.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'English',
    prompt: 'Which word is an antonym (opposite in meaning) of "scarce"?',
    options: ['Rare', 'Abundant', 'Fragile', 'Brief'],
    correctIndex: 1,
    explanation: '"Scarce" means insufficient or hard to find, whereas "abundant" means plentiful.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'English',
    prompt: 'Which sentence uses correct subject-verb agreement?',
    options: [
      'The stack of notes are on the desk.',
      'Each of the students bring a notebook.',
      'The stack of notes is on the desk.',
      'Neither Ram nor his friends is late.',
    ],
    correctIndex: 2,
    explanation: 'The singular subject "stack" agrees with the singular verb "is" regardless of the prepositional phrase "of notes."',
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
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'English',
    prompt: 'Which sentence converts "Bhima lifted the golden mace" into the passive voice accurately?',
    options: [
      'The golden mace was lifted by Bhima.',
      'Bhima had been lifting the golden mace.',
      'The golden mace lifts Bhima.',
      'Lifting the golden mace was Bhima.',
    ],
    correctIndex: 0,
    explanation: 'Passive voice promotes the object ("the golden mace") to subject position with past-participle verb ("was lifted by Bhima").',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'English',
    prompt: 'In formal writing, what is the role of a subordinating conjunction such as "although" or "because"?',
    options: [
      'To replace every noun in a paragraph',
      'To join a dependent clause to an independent clause while showing cause, contrast, or time',
      'To end interrogative sentences',
      'To capitalize proper nouns',
    ],
    correctIndex: 1,
    explanation: 'Subordinating conjunctions link a dependent idea to a main clause and clarify their logical relationship.',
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
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'English',
    prompt: 'Which sentence demonstrates dramatic irony in storytelling?',
    options: [
      'Two characters agree that lunch tastes delicious',
      'The audience knows the messenger’s letter carries a trap while the hero welcomes him warmly',
      'A poem repeats the same vowel sound across three lines',
      'A dictionary lists origins of ancient nouns',
    ],
    correctIndex: 1,
    explanation: 'Dramatic irony occurs when the audience possesses crucial knowledge that a character on stage does not yet realize.',
  },

  // --- GENERAL ---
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
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'General',
    prompt: 'What distinguishes a primary historical source from a secondary textbook summary?',
    options: [
      'A primary source is a direct artifact, diary, or record created during the period studied',
      'A primary source is always written 200 years later',
      'Secondary sources cannot cite evidence',
      'Primary sources never contain dates',
    ],
    correctIndex: 0,
    explanation: 'Primary sources provide firsthand evidence from the era itself, whereas secondary sources interpret those records later.',
  },
  {
    tier: 'Foundation',
    difficulty: 'Easy',
    subject: 'General',
    prompt: 'Why is breaking a large 3-hour study goal into focused 25-minute intervals with 5-minute breaks effective?',
    options: [
      'It sustains concentration and lowers mental fatigue compared to passive marathon cramming',
      'It deletes difficult chapters automatically',
      'It prevents reading more than one sentence',
      'It doubles exam room time limits',
    ],
    correctIndex: 0,
    explanation: 'Time-boxed focus sessions maintain high attention quality and leave short recovery gaps for consolidation.',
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
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'General',
    prompt: 'In the Pomodoro or Feynman study method, what reveals whether you truly understand a topic?',
    options: [
      'Highlighting every sentence in bright yellow',
      'Explaining the concept simply in your own words and spotting where your explanation stalls',
      'Copying definitions verbatim three times',
      'Closing the book before checking practice problems',
    ],
    correctIndex: 1,
    explanation: 'Teaching a concept aloud in plain language exposes hidden gaps in understanding immediately.',
  },
  {
    tier: 'Intermediate',
    difficulty: 'Medium',
    subject: 'General',
    prompt: 'Why do scientific journals rely on independent peer review before publishing new findings?',
    options: [
      'To test methodology, data analysis, and reproducibility through scrutiny by domain experts',
      'To guarantee every hypothesis turns out true',
      'To prevent other researchers from repeating experiments',
      'To shorten papers into one word',
    ],
    correctIndex: 0,
    explanation: 'Peer review checks whether methods, controls, and conclusions are supported by evidence before wider publication.',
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
  {
    tier: 'Master',
    difficulty: 'Hard',
    subject: 'General',
    prompt: 'Why does finding a strong statistical correlation between ice cream sales and sunburns NOT prove ice cream causes sunburns?',
    options: [
      'Correlation alone does not establish causation because a confounding factor (hot sunny weather) drives both',
      'Ice cream freezes solar ultraviolet rays',
      'Statistics never work in summer months',
      'Sunburns always precede ice cream trucks',
    ],
    correctIndex: 0,
    explanation: 'A lurking variable—warm, bright summer weather—increases both outdoor sun exposure and ice cream purchases simultaneously.',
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
