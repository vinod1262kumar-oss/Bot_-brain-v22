import React, {useEffect, useRef, useState} from 'react';
import {
  ArrowDown,
  Award,
  BookOpen,
  Compass,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import {RetroButton, RetroCard} from '@/src/components/ui/Primitives';
import {cn} from '@/src/lib/utils';

interface IntroSection {
  number: string;
  title: string;
  body: string;
  statusNote?: string;
  tone: 'butter' | 'sky' | 'amber' | 'coral' | 'peach' | 'mint' | 'soft' | 'white';
  icon: React.ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  iconColor: string;
}

const INTRO_SECTIONS: IntroSection[] = [
  {
    number: '01',
    title: 'What Bot_ brain Is',
    body: 'Bot_ brain is a privacy-first AI learning companion for school students. It brings adaptive tutoring, private study tools, and optional character-based battles into one calm workspace.',
    tone: 'butter',
    icon: Sparkles,
    iconColor: 'text-[#B45309]',
  },
  {
    number: '02',
    title: 'Problems It Aims to Solve',
    body: 'Students often juggle generic chatbots, scattered notes, and forgettable quizzes. Most platforms neither adapt to a student’s grade level nor encourage consistent, honest study effort.',
    tone: 'coral',
    icon: Compass,
    iconColor: 'text-[#9F1239]',
  },
  {
    number: '03',
    title: 'How the AI Companion Helps',
    body: 'During onboarding, students choose their age, class, subjects, and preferred learning style. The AI Tutor then tailors step-by-step explanations to match, keeping every chat private.',
    tone: 'sky',
    icon: BookOpen,
    iconColor: 'text-[#1D4ED8]',
  },
  {
    number: '04',
    title: 'Available Learning Features',
    body: 'Available now: adaptive AI Tutor, private Study Materials (PDF, image, and note uploads), Visual Explorer concept boards, server-graded Learning Challenges, Learning History, Learning Analytics, and a 20-level XP tracker using verified study time.',
    tone: 'white',
    icon: Award,
    iconColor: 'text-[#9A3412]',
  },
  {
    number: '05',
    title: 'Character-Based Learning Experience',
    body: 'Unlock and evolve 10 playable legends (200 HP each, up to 3 stages) with earned study coins. Customize with Virtual Shop cosmetics and claim guaranteed Royal Vault milestones—never spinning wheels or gambling.',
    statusNote:
      'Upcoming & prototype notes: 10 extra hero slots are locked as Coming Soon. Bhima Ji uses an imported 3D model; other heroes and AI guardians currently use procedural 3D rigs.',
    tone: 'peach',
    icon: Users,
    iconColor: 'text-[#9A3412]',
  },
  {
    number: '06',
    title: 'Fight Arena & Separate Leaderboards',
    body: 'In the 3D Fight Arena (Practice, Ranked, Training, Challenge), every attack pauses play for a subject question—wrong answers deal zero damage. Online PvP pairs real students live without substituting bots. The AI Arena Ladder and PvP Leaderboard stay strictly separate.',
    tone: 'amber',
    icon: Swords,
    iconColor: 'text-[#92400E]',
  },
  {
    number: '07',
    title: 'What Makes It Different',
    body: 'Charts, achievements, and rewards come strictly from real learning records—never placeholder stats. Google Sign-In keeps accounts private without asking for phone numbers, home addresses, school addresses, or full birth dates.',
    tone: 'soft',
    icon: ShieldCheck,
    iconColor: 'text-[#15803D]',
  },
  {
    number: '08',
    title: 'Committed to Being Free for Students',
    body: 'Core tutoring, private uploads, analytics, character unlocks, and Arena progression stay free for students and rely only on earned study coins—no real-money paywalls or gambling mechanics.',
    tone: 'mint',
    icon: HeartHandshake,
    iconColor: 'text-[#166534]',
  },
];

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

interface RevealSectionCardProps {
  section: IntroSection;
  reducedMotion: boolean;
}

function RevealSectionCard({section, reducedMotion}: RevealSectionCardProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState<boolean>(() => reducedMotion);
  const Icon = section.icon;

  useEffect(() => {
    if (reducedMotion) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Bi-directional: reveal when entering view, smoothly hide when leaving (including scrolling up)
          setVisible(entry.isIntersecting);
        }
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -4% 0px',
      },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const isShown = reducedMotion || visible;

  return (
    <article
      ref={ref}
      data-intro-section={section.number}
      data-intro-visible={isShown ? 'true' : 'false'}
      className={cn(
        'transform-gpu will-change-[opacity,transform]',
        reducedMotion
          ? 'translate-y-0 opacity-100'
          : 'transition-[opacity,transform] duration-500 ease-out motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
        isShown ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
      )}
    >
      <RetroCard tone={section.tone} className="p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <div className="flex shrink-0 flex-col items-center gap-2">
            <span className="font-mono text-xs font-semibold tracking-wider text-[#5C5851] tabular-nums">
              {section.number}
            </span>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white">
              <Icon className={cn('h-5 w-5', section.iconColor)} aria-hidden={true} />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="font-display text-lg font-bold leading-snug text-[#1E1D1B] sm:text-xl">
              {section.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#45413B] sm:text-[15px]">
              {section.body}
            </p>
            {section.statusNote ? (
              <p className="mt-3 rounded-xl border border-dashed border-[#C8C2B7] bg-white/80 px-3 py-2 text-xs leading-relaxed text-[#5C5851]">
                {section.statusNote}
              </p>
            ) : null}
          </div>
        </div>
      </RetroCard>
    </article>
  );
}

interface PreLoginIntroProps {
  busy: boolean;
  onSignIn: () => void;
}

export function PreLoginIntro({busy, onSignIn}: PreLoginIntroProps) {
  const reducedMotion = useReducedMotion();

  return (
    <section
      id="bot-brain-intro"
      aria-labelledby="bot-brain-intro-heading"
      className="mx-auto w-full max-w-3xl scroll-mt-4 overflow-x-clip px-4 pb-20 pt-10 sm:px-6 sm:pb-24 sm:pt-14"
    >
      <RetroCard
        tone="soft"
        className="mb-10 flex flex-col items-center p-6 text-center sm:mb-14 sm:p-8"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FFF4D6] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#92400E]">
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Scroll to explore</span>
        </span>
        <h2
          id="bot-brain-intro-heading"
          className="mt-4 font-display text-2xl font-bold tracking-tight text-[#1E1D1B] sm:text-3xl"
        >
          Why Bot_ brain exists—in 8 quick steps
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5C5851]">
          A quick, honest guide to what works today and what is still coming soon—before you sign in.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <RetroButton size="lg" onClick={onSignIn} disabled={busy}>
            {busy ? 'Signing you in...' : 'Start with Google'}
          </RetroButton>
          <a
            href="#intro-card-01"
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-5 text-sm font-bold text-[#1E1D1B] transition hover:bg-[#FFF4D6]"
          >
            <span>Read the 8 steps</span>
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </RetroCard>

      <div id="intro-card-01" className="scroll-mt-6 space-y-10 sm:space-y-14">
        {INTRO_SECTIONS.map((section) => (
          <RevealSectionCard
            key={section.number}
            section={section}
            reducedMotion={reducedMotion}
          />
        ))}
      </div>

      <RetroCard
        tone="butter"
        className="mt-14 flex flex-col items-center gap-4 p-6 text-center sm:mt-16 sm:p-8"
      >
        <p className="max-w-md font-display text-lg font-bold text-[#1E1D1B]">
          Ready to start learning at your own pace?
        </p>
        <p className="max-w-md text-sm text-[#45413B]">
          Sign in privately with Google to create your profile and start learning—free for students.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <RetroButton size="lg" onClick={onSignIn} disabled={busy}>
            {busy ? 'Signing you in...' : 'Start with Google'}
          </RetroButton>
          <a
            href="#login-top"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-5 text-sm font-bold text-[#1E1D1B] transition hover:bg-[#FFF4D6]"
          >
            Back to Sign In
          </a>
        </div>
      </RetroCard>
    </section>
  );
}
