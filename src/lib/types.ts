export type VoiceProvider = "edge" | "gemini" | "browser";

export type PartnerStyle =
  | "us-casual"
  | "us-slang"
  | "uk-natural"
  | "professional";

export type NativeDropFrequency = "low" | "medium" | "high";

export type VocabLevel = "easy" | "medium" | "advanced";

export type VocabSource = "code-switch" | "upgrade" | "native-drop" | "reflex";

export type VocabMastery = "new" | "practicing" | "mastered";

export interface VocabItem {
  id: string;
  phrase: string;
  meaningVi: string;
  exampleEn: string;
  nuance?: string;
  source: VocabSource;
  mastery: VocabMastery;
  practiceCount: number;
  createdAt: string;
  lastPracticedAt?: string;
}

export interface WordChoiceUpgrade {
  originalSnippet: string;
  betterPhrase: string;
  fullNativeSentence: string;
  reasonVi: string;
}

export interface NativeDropItem {
  phrase: string;
  meaningVi: string;
  register: "casual" | "slang" | "idiom" | "formal";
  exampleEn: string;
}

export interface CodeSwitchRescue {
  vietnameseTerm: string;
  englishOptions: string[];
  naturalSentence: string;
}

export interface ProNuanceAnalysis {
  nuanceVi: string;
  alternatives: {
    label: string;
    sentence: string;
    vibe: string;
  }[];
  model?: string;
}

export interface DeepCoachingReport {
  generatedAt: string;
  model: string;
  overallFeedbackVi: string;
  recurringPatternsVi: string[];
  topUpgrades: {
    youSaid: string;
    nativeVersion: string;
    whyVi: string;
  }[];
  nextSessionTopicEn: string;
  nextSessionTopicVi: string;
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  upgrades?: WordChoiceUpgrade[];
  rescues?: CodeSwitchRescue[];
  nativeDrop?: NativeDropItem;
  replyHints?: string[];
  proAnalysis?: ProNuanceAnalysis;
  challengeCompleted?: boolean;
  audioDurationMs?: number;
}

export interface ChatSession {
  id: string;
  scenario: string;
  style: PartnerStyle;
  turns: ChatTurn[];
  createdAt: string;
  updatedAt: string;
  deepCoachingSummary?: string;
  deepCoaching?: DeepCoachingReport;
}

export interface ScenarioPreset {
  id: string;
  emoji: string;
  titleVi: string;
  subtitleVi: string;
  promptContext: string;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "coffee-chat",
    emoji: "☕",
    titleVi: "Cà phê tám chuyện",
    subtitleVi: "Nhẹ nhàng, đời thường",
    promptContext:
      "Two friends catching up casually over iced coffee at a cozy cafe on a weekend afternoon.",
  },
  {
    id: "daily-recap",
    emoji: "🌤️",
    titleVi: "Kể chuyện hôm nay",
    subtitleVi: "Hôm nay có gì vui/mệt?",
    promptContext:
      "A relaxed evening check-in asking about the user's day, small wins, annoyances, or funny moments.",
  },
  {
    id: "tech-study",
    emoji: "💻",
    titleVi: "Công nghệ & Học tập",
    subtitleVi: "AI, gadget, đồ án, kỹ năng",
    promptContext:
      "Chatting about cool tech, AI tools, study struggles, productivity habits, or favorite projects.",
  },
  {
    id: "job-interview",
    emoji: "💼",
    titleVi: "Phỏng vấn & Công việc",
    subtitleVi: "Tự tin, sắc sảo hơn",
    promptContext:
      "A friendly but realistic mock interview and workplace small-talk practice.",
  },
  {
    id: "fun-debate",
    emoji: "🔥",
    titleVi: "Tranh luận vui",
    subtitleVi: "Đưa quan điểm, phản biện",
    promptContext:
      "Playful, light-hearted debate on an everyday hot take (e.g., remote work vs office, morning vs night person, AI in daily life).",
  },
  {
    id: "surprise-me",
    emoji: "🎲",
    titleVi: "Random bất ngờ",
    subtitleVi: "Partner tự bày tình huống",
    promptContext:
      "Pick a surprising, vivid, everyday mini-scenario (travel mishap, unexpected reunion, roommate drama, concert night) and jump straight in.",
  },
];

export interface AppSettings {
  fastApiKey: string;
  proApiKey: string;
  fastModel: string;
  proModel: string;
  ttsProvider: VoiceProvider;
  voiceId: string;
  speechRate: number;
  autoPlayPartner: boolean;
  progressiveCaptions: boolean;
  vocabLevel: VocabLevel;
  partnerStyle: PartnerStyle;
  nativeDropFrequency: NativeDropFrequency;
  userProfile: string;
  preferCopyPromptForPro: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  fastApiKey: "",
  proApiKey: "",
  fastModel: "gemini-3.5-flash-lite",
  proModel: "gemini-3.8-flash",
  ttsProvider: "edge",
  voiceId: "en-US-AndrewNeural",
  speechRate: 1.0,
  autoPlayPartner: true,
  progressiveCaptions: true,
  vocabLevel: "easy",
  partnerStyle: "us-casual",
  nativeDropFrequency: "medium",
  userProfile: "",
  preferCopyPromptForPro: false,
};

export const VOCAB_LEVEL_OPTIONS: {
  value: VocabLevel;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    value: "easy",
    label: "Dễ hiểu (A2–B1)",
    shortLabel: "Dễ hiểu",
    desc: "Từ cơ bản, câu ngắn, gần gũi",
  },
  {
    value: "medium",
    label: "Giao tiếp (B1–B2)",
    shortLabel: "Giao tiếp",
    desc: "Từ thông dụng & cụm động từ hay dùng",
  },
  {
    value: "advanced",
    label: "Nâng cao (B2–C1)",
    shortLabel: "Nâng cao",
    desc: "Từ đắt giá, idiom & slang bản xứ",
  },
];

export const FAST_MODEL_PRESETS = [
  { id: "gemini-3.5-flash-lite", label: "3.5 Flash-Lite (Khuyên dùng)" },
  { id: "gemini-3.8-flash", label: "3.8 Flash (Cân bằng)" },
  { id: "gemini-flash-latest", label: "Flash Latest (Tự cập nhật)" },
] as const;

export const PRO_MODEL_PRESETS = [
  { id: "gemini-3.8-flash", label: "3.8 Flash (Ổn định • Mạnh)" },
  { id: "gemini-4-hydrogen", label: "4 Hydrogen (Đời mới)" },
  { id: "gemini-3.1-pro-preview", label: "3.1 Pro Preview (Sâu)" },
  { id: "gemini-4-neon", label: "4 Neon (Cao cấp)" },
] as const;

export interface VoiceOption {
  id: string;
  label: string;
  accent: string;
}

export const EDGE_VOICES: VoiceOption[] = [
  { id: "en-US-AndrewNeural", label: "Andrew — Tự nhiên, ấm áp", accent: "US Nam" },
  { id: "en-US-AvaNeural", label: "Ava — Năng động, rõ ràng", accent: "US Nữ" },
  { id: "en-US-BrianNeural", label: "Brian — Trầm, thoải mái", accent: "US Nam" },
  { id: "en-US-EmmaNeural", label: "Emma — Thân thiện", accent: "US Nữ" },
  { id: "en-GB-RyanNeural", label: "Ryan — Tự nhiên", accent: "UK Nam" },
  { id: "en-GB-SoniaNeural", label: "Sonia — Chuẩn Anh", accent: "UK Nữ" },
];

export const GEMINI_VOICES: VoiceOption[] = [
  { id: "Puck", label: "Puck — Tự nhiên, vui vẻ", accent: "Gemini" },
  { id: "Kore", label: "Kore — Rõ ràng, trẻ trung", accent: "Gemini" },
  { id: "Fenrir", label: "Fenrir — Trầm ấm", accent: "Gemini" },
  { id: "Aoede", label: "Aoede — Mềm mại, biểu cảm", accent: "Gemini" },
];

export const PARTNER_STYLES: { value: PartnerStyle; label: string; desc: string }[] = [
  { value: "us-casual", label: "US Casual", desc: "Tự nhiên đời thường Mỹ" },
  { value: "us-slang", label: "US Slang", desc: "Trẻ trung, slang & idiom" },
  { value: "uk-natural", label: "UK Natural", desc: "Tự nhiên phong cách Anh" },
  { value: "professional", label: "Professional", desc: "Công sở, lịch sự, sắc sảo" },
];

export const NATIVE_DROP_OPTIONS: {
  value: NativeDropFrequency;
  label: string;
  desc: string;
}[] = [
  { value: "low", label: "Ít", desc: "Mỗi 5–6 lượt" },
  { value: "medium", label: "Vừa", desc: "Mỗi 3–4 lượt" },
  { value: "high", label: "Nhiều", desc: "Mỗi 1–2 lượt" },
];

export type ReflexDifficulty = "B1" | "B2" | "C1";

export type ReflexTopicId =
  | "daily"
  | "work-tech"
  | "social-slang"
  | "feelings"
  | "vault-focus";

export interface ReflexTopic {
  id: ReflexTopicId;
  emoji: string;
  labelVi: string;
  prompt: string;
}

export const REFLEX_TOPICS: ReflexTopic[] = [
  {
    id: "daily",
    emoji: "☕",
    labelVi: "Đời sống",
    prompt:
      "Everyday spoken Vietnamese situations: errands, hanging out, plans, weather, small annoyances.",
  },
  {
    id: "work-tech",
    emoji: "💻",
    labelVi: "Công việc & Tech",
    prompt:
      "Work, deadlines, studying, tech gadgets, AI, meetings, and productivity.",
  },
  {
    id: "social-slang",
    emoji: "🔥",
    labelVi: "Tám chuyện & Slang",
    prompt:
      "Fun casual stories, drama, jokes, and modern slang-friendly situations with close friends.",
  },
  {
    id: "feelings",
    emoji: "💭",
    labelVi: "Cảm xúc & Quan điểm",
    prompt:
      "Expressing opinions, hesitation, excitement, frustration, or giving advice naturally.",
  },
  {
    id: "vault-focus",
    emoji: "⚡",
    labelVi: "Ôn từ Vault",
    prompt:
      "Targeted review sentences crafted to trigger phrases from the user's Vocab Vault.",
  },
];

export interface ReflexPromptCard {
  id: string;
  vietnameseSentence: string;
  contextTagVi: string;
  targetVaultPhrase?: string | null;
  hintKeywordsEn: string[];
}

export interface ReflexEvaluation {
  userTranscript: string;
  naturalnessScore: number;
  verdictVi: string;
  wordChoiceFeedbackVi?: string | null;
  naturalVersion: string;
  nativeSlangVersion: string;
  keyPhraseToSave?: {
    phrase: string;
    meaningVi: string;
  } | null;
  usedTargetVaultPhrase: boolean;
  rescues: CodeSwitchRescue[];
}
