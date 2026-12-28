export type HeroRarity = 'Rare' | 'Epic' | 'Legendary';

export type EvolutionStageNumber = 1 | 2 | 3;

export interface HeroAbility {
  name: string;
  hindiName: string;
  summary: string;
}

export interface HeroUnlockRequirement {
  minLevel: number;
  minChallengesCompleted: number;
  minHighScoreQuizzes: number;
  minWeeklyGoalsClaimed: number;
  description: string;
}

export interface HeroEvolutionStage {
  stage: EvolutionStageNumber;
  label: string;
  coinCost: number;
  minLevel: number;
  minChallengesCompleted: number;
  auraDescription: string;
  visualChanges: string[];
}

export interface CharacterDefinition {
  id: string;
  name: string;
  hindiName: string;
  title: string;
  rarity: HeroRarity;
  hp: 200;
  description: string;
  abilities: [HeroAbility, HeroAbility, HeroAbility, HeroAbility];
  cardImage: string;
  artImage: string;
  frontImage: string;
  accentHex: string;
  secondaryHex: string;
  glowHex: string;
  unlockRequirement: HeroUnlockRequirement;
  evolutionStages: [HeroEvolutionStage, HeroEvolutionStage, HeroEvolutionStage];
}

export const HERO_HP_INVARIANT = 200 as const;

export const EVOLUTION_COSTS: Record<HeroRarity, {stage2Coins: number; stage3Coins: number; stage2Level: number; stage3Level: number; stage3Challenges: number}> = {
  Rare: {
    stage2Coins: 40,
    stage3Coins: 90,
    stage2Level: 3,
    stage3Level: 7,
    stage3Challenges: 3,
  },
  Epic: {
    stage2Coins: 60,
    stage3Coins: 120,
    stage2Level: 10,
    stage3Level: 15,
    stage3Challenges: 5,
  },
  Legendary: {
    stage2Coins: 80,
    stage3Coins: 160,
    stage2Level: 17,
    stage3Level: 20,
    stage3Challenges: 8,
  },
};

function makeEvolutionStages(rarity: HeroRarity, themeName: string, stage2Detail: string, stage3Detail: string): [HeroEvolutionStage, HeroEvolutionStage, HeroEvolutionStage] {
  const cfg = EVOLUTION_COSTS[rarity];
  return [
    {
      stage: 1,
      label: 'Classic Form',
      coinCost: 0,
      minLevel: 1,
      minChallengesCompleted: 0,
      auraDescription: `Original ${themeName} battle aura on a carved temple dais.`,
      visualChanges: [
        'Official reference turnaround stance',
        'Single golden pedestal crest ring',
        'Calm rarity ambient lighting',
      ],
    },
    {
      stage: 2,
      label: 'Awakened Form',
      coinCost: cfg.stage2Coins,
      minLevel: cfg.stage2Level,
      minChallengesCompleted: 1,
      auraDescription: stage2Detail,
      visualChanges: [
        'Twin counter-rotating energy rings',
        'Illuminated golden halo frame & stronger rim light',
        'Enhanced engraved dais inlays',
      ],
    },
    {
      stage: 3,
      label: 'Ascended Form',
      coinCost: cfg.stage3Coins,
      minLevel: cfg.stage3Level,
      minChallengesCompleted: cfg.stage3Challenges,
      auraDescription: stage3Detail,
      visualChanges: [
        'Radiant crown arch & triple orbital rings',
        'Celestial drifting gold star-spark field',
        'Full golden shrine resonance (HP remains 200)',
      ],
    },
  ];
}

export const CHARACTER_ROSTER: CharacterDefinition[] = [
  {
    id: 'shri-ram',
    name: 'Shri Ram Ji',
    hindiName: 'श्री राम जी',
    title: 'Maryada Purushottam',
    rarity: 'Legendary',
    hp: 200,
    description:
      'Embodiment of righteousness, patience, and unwavering discipline. Wields the sacred bow Kodanda with serene mastery.',
    abilities: [
      {name: 'Kodanda', hindiName: 'कोदण्ड बाण', summary: 'Precision sacred arrow volley fired from the golden bow Kodanda.'},
      {name: 'Agneyastra', hindiName: 'अग्नेयास्त्र', summary: 'Radiant solar-fire arrow illuminating the path of dharma.'},
      {name: 'Varunastra', hindiName: 'वरुणास्त्र', summary: 'Focused water-element wave restoring balance and calm.'},
      {name: 'Brahmastra', hindiName: 'ब्रह्मास्त्र', summary: 'Supreme celestial weapon invoked only with utmost wisdom.'},
    ],
    cardImage: '/assets/characters/shri-ram-card.png',
    artImage: '/assets/characters/shri-ram-art.png',
    frontImage: '/assets/characters/shri-ram-front.png',
    accentHex: '#F59E0B',
    secondaryHex: '#EA580C',
    glowHex: '#FCD34D',
    unlockRequirement: {
      minLevel: 20,
      minChallengesCompleted: 15,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 2,
      description: 'Reach Level 20, complete 15 challenges, and claim 2 Weekly Goals.',
    },
    evolutionStages: makeEvolutionStages(
      'Legendary',
      'Solar Dharma',
      'Ignites twin amber-gold solar rings around the sacred shrine.',
      'Ascends into a blazing golden mandala crowned with floating dharma sparks.',
    ),
  },
  {
    id: 'shri-krishna',
    name: 'Shri Krishna Ji',
    hindiName: 'श्री कृष्ण जी',
    title: 'Divine Strategist',
    rarity: 'Legendary',
    hp: 200,
    description:
      'Master strategist, guide, and beacon of calm clarity. Balances cosmic insight with timeless wisdom from the Bhagavad Gita.',
    abilities: [
      {name: 'Sudarshana', hindiName: 'सुदर्शन चक्र', summary: 'Spinning disc of pure clarity and cosmic precision.'},
      {name: 'Panchajanya', hindiName: 'पांचजन्य', summary: 'Resonant conch call inspiring focus and steady courage.'},
      {name: 'Kaumodaki', hindiName: 'कौमोदकी', summary: 'Legendary golden mace symbolizing principled resolve.'},
      {name: 'Guidance', hindiName: 'दिव्य मार्गदर्शन', summary: 'Strategic insight revealing the clearest path forward.'},
    ],
    cardImage: '/assets/characters/shri-krishna-card.png',
    artImage: '/assets/characters/shri-krishna-art.png',
    frontImage: '/assets/characters/shri-krishna-front.png',
    accentHex: '#38BDF8',
    secondaryHex: '#F5C451',
    glowHex: '#7DD3FC',
    unlockRequirement: {
      minLevel: 18,
      minChallengesCompleted: 12,
      minHighScoreQuizzes: 5,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 18, complete 12 challenges, and score 80%+ on 5 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Legendary',
      'Celestial Azure',
      'Summons dual sapphire-gold orbital halos mirroring Sudarshana resonance.',
      'Manifests a shimmering astral sky dome with peacock-gold drifting motes.',
    ),
  },
  {
    id: 'hanuman',
    name: 'Hanuman Ji',
    hindiName: 'हनुमान जी',
    title: 'Mahaveer',
    rarity: 'Epic',
    hp: 200,
    description:
      'Symbol of fearless devotion, immense strength, and swift loyalty. Stands ready to overcome any challenge through determination.',
    abilities: [
      {name: 'Gada', hindiName: 'गदा', summary: 'Powerful golden mace strike symbolizing steadfast strength.'},
      {name: 'Ashta Siddhi', hindiName: 'अष्ट सिद्धि', summary: 'Eight sacred powers enabling adaptable mastery.'},
      {name: 'Vayu Speed', hindiName: 'वायु वेग', summary: 'Wind-swift momentum inspired by his father Vayu.'},
      {name: 'Sanjeevani', hindiName: 'संजीवनी', summary: 'Restorative resolve that revives spirit and focus.'},
    ],
    cardImage: '/assets/characters/hanuman-card.png',
    artImage: '/assets/characters/hanuman-art.png',
    frontImage: '/assets/characters/hanuman-front.png',
    accentHex: '#EF4444',
    secondaryHex: '#F59E0B',
    glowHex: '#FCA5A5',
    unlockRequirement: {
      minLevel: 9,
      minChallengesCompleted: 5,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 9 and complete 5 learning challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Vermilion Valor',
      'Kindles crimson-gold wind spirals framing the temple dais.',
      'Ascends with radiant ember-gold rings and rising sparks of devotion.',
    ),
  },
  {
    id: 'lakshmana',
    name: 'Lakshmana',
    hindiName: 'लक्ष्मण जी',
    title: 'Warrior of Ayodhya',
    rarity: 'Epic',
    hp: 200,
    description:
      'Tireless protector renowned for sharp vigilance, loyalty, and disciplined archery honed through years of dedicated training.',
    abilities: [
      {name: 'Divine Bow', hindiName: 'दिव्य धनुष', summary: 'Swift, accurate bow work anchored by steady posture.'},
      {name: 'Indrastra', hindiName: 'इन्द्रास्त्र', summary: 'Cascading thunder-arrow volley across the sky.'},
      {name: 'Celestial', hindiName: 'देवी बाण', summary: 'Radiant sky-forged arrow honed through vigilance.'},
      {name: 'Vigilance', hindiName: 'सतर्कता', summary: 'Unblinking focus keeping allies safe and prepared.'},
    ],
    cardImage: '/assets/characters/lakshmana-card.png',
    artImage: '/assets/characters/lakshmana-art.png',
    frontImage: '/assets/characters/lakshmana-front.png',
    accentHex: '#10B981',
    secondaryHex: '#F5C451',
    glowHex: '#6EE7B7',
    unlockRequirement: {
      minLevel: 11,
      minChallengesCompleted: 6,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 11 and complete 6 learning challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Emerald Forest',
      'Weaves emerald-gold sentinel rings representing constant watch.',
      'Surrounds the dais with triple jade-gold rings and starlit forest motes.',
    ),
  },
  {
    id: 'arjuna',
    name: 'Arjuna',
    hindiName: 'अर्जुन',
    title: 'Greatest Archer',
    rarity: 'Epic',
    hp: 200,
    description:
      'Famed for laser-sharp concentration and mastery of the bow Gandiva. Always strives to refine skill through dedicated practice.',
    abilities: [
      {name: 'Gandiva', hindiName: 'गाण्डीव धनुष', summary: 'Unmatched precision shots drawn from the celestial Gandiva.'},
      {name: 'Pashupatastra', hindiName: 'पाशुपतास्त्र', summary: 'Rare boon earned through extraordinary discipline.'},
      {name: 'Agneyastra', hindiName: 'अग्नेयास्त्र', summary: 'Focused arc of flame lighting the chosen target.'},
      {name: 'Varunastra', hindiName: 'वरुणास्त्र', summary: 'Fluid counter-stream balancing intense energy.'},
    ],
    cardImage: '/assets/characters/arjuna-card.png',
    artImage: '/assets/characters/arjuna-art.png',
    frontImage: '/assets/characters/arjuna-front.png',
    accentHex: '#3B82F6',
    secondaryHex: '#E0F2FE',
    glowHex: '#93C5FD',
    unlockRequirement: {
      minLevel: 13,
      minChallengesCompleted: 7,
      minHighScoreQuizzes: 3,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 13, complete 7 challenges, and score 80%+ on 3 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Cobalt Focus',
      'Locks dual sapphire precision rings around Arjuna’s turnaround frame.',
      'Crowns the dais with gleaming blue-silver orbital arcs and star motes.',
    ),
  },
  {
    id: 'bhima',
    name: 'Bhima',
    hindiName: 'भीम',
    title: 'Son of Vayu',
    rarity: 'Rare',
    hp: 200,
    description:
      'Mighty protector powered by boundless stamina and fearless warmth. Unlocked first to accompany every student from day one.',
    abilities: [
      {name: 'Gada Yuddha', hindiName: 'गदा युद्ध', summary: 'Formidable mace mastery built on sheer balance and power.'},
      {name: 'Vayu Force', hindiName: 'वायु शक्ति', summary: 'Gusting surge of unstoppable wind-born energy.'},
      {name: 'Strength', hindiName: 'बल प्रहार', summary: 'Decisive stance anchoring steady endurance.'},
      {name: 'Mahabal', hindiName: 'महाबल', summary: 'Legendary resilience inspiring confidence under pressure.'},
    ],
    cardImage: '/assets/characters/bhima-card.png',
    artImage: '/assets/characters/bhima-art.png',
    frontImage: '/assets/characters/bhima-front.png',
    accentHex: '#2563EB',
    secondaryHex: '#F5C451',
    glowHex: '#60A5FA',
    unlockRequirement: {
      minLevel: 1,
      minChallengesCompleted: 0,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Starter hero — unlocked automatically for every Bot_ brain student.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Tempest Azure',
      'Adds twin cobalt-gold storm bands circling the marble dais.',
      'Unlocks triple sky-gold orbital halos with energized gale particles.',
    ),
  },
  {
    id: 'karna',
    name: 'Karna',
    hindiName: 'कर्ण',
    title: 'Danveer',
    rarity: 'Rare',
    hp: 200,
    description:
      'Renowned archer admired for unmatched generosity, courage, and perseverance through every adversity.',
    abilities: [
      {name: 'Vijaya', hindiName: 'विजय धनुष', summary: 'Sturdy golden bow symbolizing tireless willpower.'},
      {name: 'Vasavi Shakti', hindiName: 'वासवी शक्ति', summary: 'Blazing dart of golden radiance held in reserve.'},
      {name: 'Nagastra', hindiName: 'नागास्त्र', summary: 'Swift winding strike demanding absolute timing.'},
      {name: 'Archery', hindiName: 'असाधारण', summary: 'Masterful marksmanship refined through lifelong grit.'},
    ],
    cardImage: '/assets/characters/karna-card.png',
    artImage: '/assets/characters/karna-art.png',
    frontImage: '/assets/characters/karna-front.png',
    accentHex: '#D97706',
    secondaryHex: '#DC2626',
    glowHex: '#FBBF24',
    unlockRequirement: {
      minLevel: 2,
      minChallengesCompleted: 1,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 2 and complete 1 learning challenge.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Sunlit Crimson',
      'Frames Karna with solar-gold armor gleam and dual flame-gold rings.',
      'Radiates full sunrise crest halos with drifting golden embers.',
    ),
  },
  {
    id: 'bhishma',
    name: 'Bhishma Pitamah',
    hindiName: 'भीष्म पितामह',
    title: 'Grand Warrior',
    rarity: 'Rare',
    hp: 200,
    description:
      'Wise elder statesman bound by iron-clad vows and unmatched tactical mastery across generations.',
    abilities: [
      {name: 'Divine Bow', hindiName: 'दिव्य धनुष', summary: 'Seasoned precision backed by decades of discipline.'},
      {name: 'Pratigna', hindiName: 'प्रतिज्ञा शक्ति', summary: 'Unshakeable oath symbolizing absolute reliability.'},
      {name: 'Ichha Mrityu', hindiName: 'इच्छा मृत्यु', summary: 'Legendary composure demonstrating supreme self-control.'},
      {name: 'Warfare', hindiName: 'रण कौशल', summary: 'Deep strategic wisdom reading every situation calmly.'},
    ],
    cardImage: '/assets/characters/bhishma-card.png',
    artImage: '/assets/characters/bhishma-art.png',
    frontImage: '/assets/characters/bhishma-front.png',
    accentHex: '#94A3B8',
    secondaryHex: '#38BDF8',
    glowHex: '#CBD5E1',
    unlockRequirement: {
      minLevel: 4,
      minChallengesCompleted: 2,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 4 and complete 2 learning challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Silver Frost',
      'Adds twin platinum-azure honor rings around the shrine pedestal.',
      'Illuminates a serene crystalline crown arc with pale silver motes.',
    ),
  },
  {
    id: 'ghatotkacha',
    name: 'Ghatotkacha',
    hindiName: 'घटोत्कच',
    title: 'Rakshasa Warrior',
    rarity: 'Rare',
    hp: 200,
    description:
      'Loyal giant-hearted hero uniting Bhima’s courage with extraordinary aerial agility and illusion craft.',
    abilities: [
      {name: 'Maya Yuddha', hindiName: 'माया युद्ध', summary: 'Clever mystical tactics shifting the tempo of inquiry.'},
      {name: 'Aerial', hindiName: 'आकाश गमन', summary: 'Soaring leap rising effortlessly above obstacles.'},
      {name: 'Illusion', hindiName: 'मोहिनी शक्ति', summary: 'Shifting mirage patterns dazzling observers.'},
      {name: 'Super Strength', hindiName: 'अतुल बल', summary: 'Immense strength channeled gently for allies.'},
    ],
    cardImage: '/assets/characters/ghatotkacha-card.png',
    artImage: '/assets/characters/ghatotkacha-art.png',
    frontImage: '/assets/characters/ghatotkacha-front.png',
    accentHex: '#8B5CF6',
    secondaryHex: '#38BDF8',
    glowHex: '#C4B5FD',
    unlockRequirement: {
      minLevel: 6,
      minChallengesCompleted: 3,
      minHighScoreQuizzes: 1,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 6, complete 3 challenges, and score 80%+ on 1 quiz.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Amethyst Twilight',
      'Engages violet-gold illusion bands spinning smoothly in orbit.',
      'Projects a majestic twilight ring dome speckled with amethyst sparks.',
    ),
  },
  {
    id: 'ravana',
    name: 'Ravana',
    hindiName: 'रावण',
    title: 'King of Lanka',
    rarity: 'Legendary',
    hp: 200,
    description:
      'Scholarly ruler of golden Lanka celebrated for deep Vedic knowledge, devotion to Shiva, and formidable mastery.',
    abilities: [
      {name: 'Shiva Devotion', hindiName: 'शिव भक्ति', summary: 'Unwavering intensity earned through disciplined penance.'},
      {name: 'Knowledge', hindiName: 'देवी ज्ञान', summary: 'Vast encyclopedic wisdom spanning arts and sciences.'},
      {name: 'Maya', hindiName: 'माया शक्ति', summary: 'Intricate illusion craft testing sharpest discernment.'},
      {name: 'Warfare', hindiName: 'रण कौशल', summary: 'Commanding royal strategy across every domain.'},
    ],
    cardImage: '/assets/characters/ravana-card.png',
    artImage: '/assets/characters/ravana-art.png',
    frontImage: '/assets/characters/ravana-front.png',
    accentHex: '#B91C1C',
    secondaryHex: '#F5C451',
    glowHex: '#F87171',
    unlockRequirement: {
      minLevel: 16,
      minChallengesCompleted: 10,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 16 and complete 10 learning challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Legendary',
      'Obsidian & Gold',
      'Encircles Lanka’s monarch in molten gold and crimson aura rings.',
      'Ignites a regal triple-crown golden citadel aura with ember motes.',
    ),
  },
  {
    id: 'duryodhana',
    name: 'Duryodhana',
    hindiName: 'दुर्योधन',
    title: 'Kuru Prince',
    rarity: 'Epic',
    hp: 200,
    description:
      'Formidable crown prince of Hastinapura, wielding heavy iron mace strikes and unyielding determination.',
    abilities: [
      {name: 'Gada Smash', hindiName: 'गदा प्रहार', summary: 'Heavy iron mace strike shattering defense.'},
      {name: 'Iron Resolve', hindiName: 'लोह संकल्प', summary: 'Unyielding armor aura absorbing incoming impact.'},
      {name: 'Kuru Might', hindiName: 'कुरु बल', summary: 'Overwhelming shoulder charge across the arena.'},
      {name: 'Vajra Stance', hindiName: 'वज्र मुद्रा', summary: 'Impenetrable martial posture testing opponents.'},
    ],
    cardImage: '/assets/characters/duryodhana-card.png',
    artImage: '/assets/characters/duryodhana-art.png',
    frontImage: '/assets/characters/duryodhana-front.png',
    accentHex: '#7C2D12',
    secondaryHex: '#DC2626',
    glowHex: '#F87171',
    unlockRequirement: {
      minLevel: 8,
      minChallengesCompleted: 4,
      minHighScoreQuizzes: 1,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 8, complete 4 challenges, and score 80%+ on 1 quiz.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Crimson Iron',
      'Surrounds Duryodhana in heavy iron-red battle resonance.',
      'Unlocks radiant basalt and crimson ascension rings.',
    ),
  },
  {
    id: 'yudhishthira',
    name: 'Yudhishthira',
    hindiName: 'युधिष्ठिर',
    title: 'Dharmaraja',
    rarity: 'Epic',
    hp: 200,
    description:
      'Steadfast elder Pandava prince embodying absolute truth, righteousness, and calm moral clarity.',
    abilities: [
      {name: 'Spear of Truth', hindiName: 'सत्य शूल', summary: 'Precise righteous thrust guided by unwavering integrity.'},
      {name: 'Dharma Shield', hindiName: 'धर्म कवच', summary: 'Serene white-gold barrier repelling falsehood.'},
      {name: 'Calm Focus', hindiName: 'शांत चित्त', summary: 'Mental composure clearing away distractions.'},
      {name: 'Royal Decree', hindiName: 'राज आज्ञा', summary: 'Commanding tactical presence restoring balance.'},
    ],
    cardImage: '/assets/characters/yudhishthira-card.png',
    artImage: '/assets/characters/yudhishthira-art.png',
    frontImage: '/assets/characters/yudhishthira-front.png',
    accentHex: '#0284C7',
    secondaryHex: '#FACC15',
    glowHex: '#38BDF8',
    unlockRequirement: {
      minLevel: 10,
      minChallengesCompleted: 5,
      minHighScoreQuizzes: 2,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 10, complete 5 challenges, and score 80%+ on 2 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Azure Dharma',
      'Kindles serene azure-gold truth rings.',
      'Manifests radiant crystal-gold righteousness aura.',
    ),
  },
  {
    id: 'indrajit',
    name: 'Indrajit',
    hindiName: 'इन्द्रजित्',
    title: 'Master of Illusions',
    rarity: 'Legendary',
    hp: 200,
    description:
      'Formidable warrior prince possessing supreme celestial weapons and master phantom illusion craft.',
    abilities: [
      {name: 'Phantom Arrow', hindiName: 'मायवी बाण', summary: 'Stealthy illusionary projectile striking unexpectedly.'},
      {name: 'Nagapasha', hindiName: 'नागपाश', summary: 'Winding serpent snare binding opposing movement.'},
      {name: 'Invisibility', hindiName: 'अदृश्य रूप', summary: 'Shifting spectral veil confusing opponents.'},
      {name: 'Brahmanda Dart', hindiName: 'ब्रह्माण्ड प्रक्षेप', summary: 'Ultimate celestial projectile of dark phantom energy.'},
    ],
    cardImage: '/assets/characters/indrajit-card.png',
    artImage: '/assets/characters/indrajit-art.png',
    frontImage: '/assets/characters/indrajit-front.png',
    accentHex: '#581C87',
    secondaryHex: '#C084FC',
    glowHex: '#E879F9',
    unlockRequirement: {
      minLevel: 15,
      minChallengesCompleted: 9,
      minHighScoreQuizzes: 3,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 15, complete 9 challenges, and score 80%+ on 3 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Legendary',
      'Phantom Violet',
      'Surrounds Indrajit in deep amethyst illusion bands.',
      'Ascends with pulsing violet astral stellar rings.',
    ),
  },
  {
    id: 'sugriva',
    name: 'Sugriva',
    hindiName: 'सुग्रीव',
    title: 'King of Kishkindha',
    rarity: 'Rare',
    hp: 200,
    description:
      'Valiant Vanara monarch endowed with solar strength, fierce loyalty, and unyielding courage.',
    abilities: [
      {name: 'Solar Sweep', hindiName: 'सूर्य प्रहार', summary: 'Blazing sun-gold strike carrying forest momentum.'},
      {name: 'Vanara Leap', hindiName: 'वानर छलांग', summary: 'Acrobatically swift repositioning maneuver.'},
      {name: 'Primal Roar', hindiName: 'सिंह गर्जन', summary: 'Inspiriting rally boosting combat focus.'},
      {name: 'Kishkindha Might', hindiName: 'किष्किंधा बल', summary: 'Combined earthy and solar strike.'},
    ],
    cardImage: '/assets/characters/sugriva-card.png',
    artImage: '/assets/characters/sugriva-art.png',
    frontImage: '/assets/characters/sugriva-front.png',
    accentHex: '#D97706',
    secondaryHex: '#FBBF24',
    glowHex: '#FDE68A',
    unlockRequirement: {
      minLevel: 5,
      minChallengesCompleted: 2,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 5 and complete 2 challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Solar Gold',
      'Kindles golden sun rings around the dais.',
      'Radiates brilliant solar coronas and glowing amber motes.',
    ),
  },
  {
    id: 'angada',
    name: 'Angada',
    hindiName: 'अंगद',
    title: 'Vanara Prince',
    rarity: 'Rare',
    hp: 200,
    description:
      'Fearless prince of Kishkindha renowned for unmatched footed strength and unshakeable resolve.',
    abilities: [
      {name: 'Firm Foot', hindiName: 'अचल पैर', summary: 'Unmovable stance that absorbs enemy impact.'},
      {name: 'Crushing Blow', hindiName: 'वज्र प्रहार', summary: 'Stone-shattering punch delivered with precision.'},
      {name: 'Swift Charge', hindiName: 'वेगवान प्रहार', summary: 'Rapid forward thrust breaking defenses.'},
      {name: 'Royal Valour', hindiName: 'राज शौर्य', summary: 'Courageous surge inspiring renewed stamina.'},
    ],
    cardImage: '/assets/characters/angada-card.png',
    artImage: '/assets/characters/angada-art.png',
    frontImage: '/assets/characters/angada-front.png',
    accentHex: '#B45309',
    secondaryHex: '#F59E0B',
    glowHex: '#FCD34D',
    unlockRequirement: {
      minLevel: 7,
      minChallengesCompleted: 3,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 7 and complete 3 challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Amber Stone',
      'Surrounds Angada in heavy amber-gold rings.',
      'Unlocks glowing crown rings of stone and sun.',
    ),
  },
  {
    id: 'parashurama',
    name: 'Parashurama',
    hindiName: 'परशुराम',
    title: 'Eternal Sage Warrior',
    rarity: 'Legendary',
    hp: 200,
    description:
      'Immortal Brahmin warrior sage wielding the divine battle axe gifted by Lord Shiva with supreme mastery.',
    abilities: [
      {name: 'Parashu Axe', hindiName: 'परशु प्रहार', summary: 'Devastating celestial axe swing forged in penance.'},
      {name: 'Shiva Boon', hindiName: 'शिव वरदान', summary: 'Radiant crescent energy wave sweeping opponents.'},
      {name: 'Axe Throw', hindiName: 'परशु प्रक्षेपण', summary: 'Returning thrown axe cutting through distance.'},
      {name: 'Brahmarshi Wrath', hindiName: 'ब्रह्मर्षि क्रोध', summary: 'Ultimate divine sage fury shaking the heavens.'},
    ],
    cardImage: '/assets/characters/parashurama-card.png',
    artImage: '/assets/characters/parashurama-art.png',
    frontImage: '/assets/characters/parashurama-front.png',
    accentHex: '#047857',
    secondaryHex: '#34D399',
    glowHex: '#6EE7B7',
    unlockRequirement: {
      minLevel: 19,
      minChallengesCompleted: 14,
      minHighScoreQuizzes: 4,
      minWeeklyGoalsClaimed: 1,
      description: 'Reach Level 19, complete 14 challenges, and score 80%+ on 4 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Legendary',
      'Emerald Penance',
      'Engages deep emerald-gold ascetic aura rings.',
      'Ascends into a blazing forest-sage mandala with sacred sparks.',
    ),
  },
  {
    id: 'dronacharya',
    name: 'Dronacharya',
    hindiName: 'द्रोणाचार्य',
    title: 'Supreme Guru & Archer',
    rarity: 'Epic',
    hp: 200,
    description:
      'Legendary royal preceptor of Kuru princes, unmatched in martial science and tactical instruction.',
    abilities: [
      {name: 'Guru Volley', hindiName: 'गुरु शर', summary: 'Flawless instructional arrow strike hitting weak points.'},
      {name: 'Tactical Insight', hindiName: 'रणनीति ज्ञान', summary: 'Analytical maneuver reducing incoming damage.'},
      {name: 'Astra Mastery', hindiName: 'अस्त्र कौशल', summary: 'Advanced projectile skill honed through decades.'},
      {name: 'Preceptor Command', hindiName: 'आचार्य आदेश', summary: 'Commanding discipline strike stunning opponents.'},
    ],
    cardImage: '/assets/characters/dronacharya-card.png',
    artImage: '/assets/characters/dronacharya-art.png',
    frontImage: '/assets/characters/dronacharya-front.png',
    accentHex: '#92400E',
    secondaryHex: '#FBBF24',
    glowHex: '#FDE68A',
    unlockRequirement: {
      minLevel: 12,
      minChallengesCompleted: 6,
      minHighScoreQuizzes: 2,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 12, complete 6 challenges, and score 80%+ on 2 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Golden Preceptor',
      'Surrounds Dronacharya in scholarly gold and bronze rings.',
      'Illuminates a majestic sage-gold celestial halo.',
    ),
  },
  {
    id: 'kumbhakarna',
    name: 'Kumbhakarna',
    hindiName: 'कुम्भकर्ण',
    title: 'Titanic Awakening',
    rarity: 'Epic',
    hp: 200,
    description:
      'Colossal titan warrior of Lanka renowned for sleeping strength and earth-shaking physical power.',
    abilities: [
      {name: 'Titanic Slam', hindiName: 'महाकाय प्रहार', summary: 'Massive earth-shaking blow creating shockwaves.'},
      {name: 'Colossal Fortitude', hindiName: 'वज्र शरीर', summary: 'Impenetrable endurance absorbing heavy strikes.'},
      {name: 'Awakening Surge', hindiName: 'जागरण शक्ति', summary: 'Explosive burst of tremendous physical energy.'},
      {name: 'Mountain Crush', hindiName: 'पर्वत भेदन', summary: 'Ultimate titanic blow cracking the arena ground.'},
    ],
    cardImage: '/assets/characters/kumbhakarna-card.png',
    artImage: '/assets/characters/kumbhakarna-art.png',
    frontImage: '/assets/characters/kumbhakarna-front.png',
    accentHex: '#7F1D1D',
    secondaryHex: '#F97316',
    glowHex: '#FCA5A5',
    unlockRequirement: {
      minLevel: 14,
      minChallengesCompleted: 8,
      minHighScoreQuizzes: 2,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 14, complete 8 challenges, and score 80%+ on 2 quizzes.',
    },
    evolutionStages: makeEvolutionStages(
      'Epic',
      'Volcanic Titan',
      'Kindles dark crimson and volcanic earth rings.',
      'Radiates glowing tectonic ember-gold aura.',
    ),
  },
  {
    id: 'jatayu',
    name: 'Jatayu',
    hindiName: 'जटायु',
    title: 'Noble Divine Vulture',
    rarity: 'Rare',
    hp: 200,
    description:
      'Noble divine bird protector who displayed ultimate courage and sacrifice in defense of dharma.',
    abilities: [
      {name: 'Sky Talon', hindiName: 'गगन प्रहार', summary: 'Swift aerial dive strike with razor talons.'},
      {name: 'Wing Gale', hindiName: 'पंख आंधी', summary: 'Powerful gust pushing back attackers.'},
      {name: 'Noble Sacrifice', hindiName: 'वीर बलिदान', summary: 'Unyielding resolve hardening defense.'},
      {name: 'Celestial Flight', hindiName: 'दिव्य उड़ान', summary: 'Soaring aerial maneuver avoiding damage.'},
    ],
    cardImage: '/assets/characters/jatayu-card.png',
    artImage: '/assets/characters/jatayu-art.png',
    frontImage: '/assets/characters/jatayu-front.png',
    accentHex: '#C2410C',
    secondaryHex: '#FDBA74',
    glowHex: '#FED7AA',
    unlockRequirement: {
      minLevel: 3,
      minChallengesCompleted: 1,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 3 and complete 1 challenge.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Sky Gold',
      'Frames Jatayu in soaring sky-gold rings.',
      'Unlocks luminous feathered golden halo rings.',
    ),
  },
  {
    id: 'vibhishana',
    name: 'Vibhishana',
    hindiName: 'विभीषण',
    title: 'Righteous Advisor of Lanka',
    rarity: 'Rare',
    hp: 200,
    description:
      'Wise and righteous royal advisor who championed truth and moral integrity above all else.',
    abilities: [
      {name: 'Righteous Shield', hindiName: 'धर्म ढाल', summary: 'Protective barrier of pure moral clarity.'},
      {name: 'Wisdom Ray', hindiName: 'विवेक बाण', summary: 'Focused projectile piercing confusion.'},
      {name: 'Truth Guidance', hindiName: 'सत्य पथ', summary: 'Calm tactical insight steadying posture.'},
      {name: 'Noble Counsel', hindiName: 'नीति प्रहार', summary: 'Principled strike restoring righteous balance.'},
    ],
    cardImage: '/assets/characters/vibhishana-card.png',
    artImage: '/assets/characters/vibhishana-art.png',
    frontImage: '/assets/characters/vibhishana-front.png',
    accentHex: '#0369A1',
    secondaryHex: '#38BDF8',
    glowHex: '#7DD3FC',
    unlockRequirement: {
      minLevel: 6,
      minChallengesCompleted: 3,
      minHighScoreQuizzes: 0,
      minWeeklyGoalsClaimed: 0,
      description: 'Reach Level 6 and complete 3 challenges.',
    },
    evolutionStages: makeEvolutionStages(
      'Rare',
      'Azure Wisdom',
      'Adds serene sapphire-silver honor rings.',
      'Illuminates crystal azure crown aura with clean sparks.',
    ),
  },
];

export const CHARACTER_BY_ID: Record<string, CharacterDefinition> = Object.fromEntries(
  CHARACTER_ROSTER.map((c) => [c.id, c]),
);

export const RARITY_STYLE: Record<HeroRarity, {badge: string; ring: string; border: string; text: string}> = {
  Rare: {
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
    ring: '#38BDF8',
    border: 'border-sky-400/40',
    text: 'text-sky-300',
  },
  Epic: {
    badge: 'bg-purple-500/20 text-purple-200 border-purple-400/50',
    ring: '#A855F7',
    border: 'border-purple-400/45',
    text: 'text-purple-300',
  },
  Legendary: {
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
    ring: '#F5C451',
    border: 'border-amber-400/55',
    text: 'text-amber-300',
  },
};

export type FutureSilhouetteKey =
  | 'crested-archer'
  | 'twin-crown'
  | 'lotus-sage'
  | 'winged-guardian'
  | 'sun-halberd'
  | 'moon-shield'
  | 'storm-mace'
  | 'trident-sentinel'
  | 'serpent-helm'
  | 'astral-spear';

export interface FutureCharacterSlot {
  id: string;
  slotNumber: number;
  silhouetteKey: FutureSilhouetteKey;
  status: 'COMING SOON';
  message: 'New heroes are arriving in a future update.';
  tintHex: string;
  borderTintHex: string;
}

export const FUTURE_CHARACTER_SLOTS: FutureCharacterSlot[] = [
  {id: 'future-slot-01', slotNumber: 1, silhouetteKey: 'crested-archer', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#1E293B', borderTintHex: '#475569'},
  {id: 'future-slot-02', slotNumber: 2, silhouetteKey: 'twin-crown', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#1E1B4B', borderTintHex: '#4F46E5'},
  {id: 'future-slot-03', slotNumber: 3, silhouetteKey: 'lotus-sage', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#0F2A2E', borderTintHex: '#0D9488'},
  {id: 'future-slot-04', slotNumber: 4, silhouetteKey: 'winged-guardian', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#231942', borderTintHex: '#7C3AED'},
  {id: 'future-slot-05', slotNumber: 5, silhouetteKey: 'sun-halberd', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#2B1F16', borderTintHex: '#92400E'},
  {id: 'future-slot-06', slotNumber: 6, silhouetteKey: 'moon-shield', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#10243D', borderTintHex: '#0369A1'},
  {id: 'future-slot-07', slotNumber: 7, silhouetteKey: 'storm-mace', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#271C2E', borderTintHex: '#86198F'},
  {id: 'future-slot-08', slotNumber: 8, silhouetteKey: 'trident-sentinel', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#132724', borderTintHex: '#047857'},
  {id: 'future-slot-09', slotNumber: 9, silhouetteKey: 'serpent-helm', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#2D1A1F', borderTintHex: '#9F1239'},
  {id: 'future-slot-10', slotNumber: 10, silhouetteKey: 'astral-spear', status: 'COMING SOON', message: 'New heroes are arriving in a future update.', tintHex: '#162038', borderTintHex: '#334155'},
];

