// Home page copy (story A11). Class days and times per group are set by the
// admin under Set-up › Terms and loaded from the portal, so they are not here.

export const HERO = {
  eyebrow: 'Online Hifdh classes · 10-week terms',
  title: 'Memorise the Qur’an with a teacher, one lesson at a time',
  subtitle:
    'Separate classes for brothers and sisters. Each lesson you recite your new portion, revise a set part with your revision partner, and get tajweed support when you need it. Your record is online, so you always know what to prepare.',
}

export const HIGHLIGHTS = [
  {
    icon: 'pen',
    title: 'Recite every lesson',
    text: 'Recite your new Hifdh to a teacher each lesson. Your teacher sets the next portion with you.',
  },
  {
    icon: 'link',
    title: 'Revise with a partner',
    text: 'You are paired with a revision partner (or a group of three) and revise a set portion each week.',
  },
  {
    icon: 'book',
    title: 'Tajweed support',
    text: 'Help with your tajweed as it comes up in your own portion, if you need it.',
  },
  {
    icon: 'chart',
    title: 'Your record online',
    text: 'Open your record from your personal link: this week’s targets, your 10 weeks, your juz and attendance.',
  },
] as const

export interface LessonStep {
  when: string
  title: string
  points: string[]
}

/** How the course works: the real lesson pattern. */
export const LESSONS: LessonStep[] = [
  {
    when: 'First lesson',
    title: 'Welcome and induction',
    points: ['Welcome and induction to the class', 'Reading your new Hifdh with your teacher'],
  },
  {
    when: 'Each lesson',
    title: 'Recite, revise, improve',
    points: [
      'Recite your new portion to your teacher',
      'Revise the part you were set (with your revision partner before class)',
      'Tajweed support, if needed',
    ],
  },
  {
    when: 'Last lesson',
    title: 'New Hifdh and a mini graduation',
    points: ['Your new Hifdh for the term', 'A mini graduation to mark how far you have come'],
  },
]

export const FAQS = [
  {
    q: 'Who are the classes for?',
    a: 'Anyone who can read the Qur’an and wants to memorise with a teacher, whether starting out or continuing their Hifdh. Brothers and sisters have separate classes and teachers.',
  },
  {
    q: 'How long is a term?',
    a: 'Each term is 10 weekly classes. You can carry on into the next term, and your earlier terms stay on your record.',
  },
  {
    q: 'How do I see my progress?',
    a: 'Every student gets a personal link and a 4-digit PIN. It opens your own record on your phone. Nobody else can see it.',
  },
]
