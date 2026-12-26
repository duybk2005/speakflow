import {
  ChatSession,
  NativeDropFrequency,
  PartnerStyle,
  VocabLevel,
} from "@/lib/types";

export function buildVocabLevelGuide(level: VocabLevel = "easy"): string {
  switch (level) {
    case "advanced":
      return "VOCABULARY LEVEL (B2-C1 Advanced): Use rich, expressive everyday idioms, phrasal verbs, and natural native slang. Keep Partner replies concise (2-3 short sentences, ~25-42 words total).";
    case "medium":
      return "VOCABULARY LEVEL (B1-B2 Conversational): Use friendly, everyday conversational vocabulary and common phrasal verbs. Avoid obscure literary words. Keep Partner replies short (2 short sentences, ~20-35 words total).";
    case "easy":
    default:
      return "VOCABULARY LEVEL (A2-B1 Friendly & Easy): STRICTLY use simple, warm, high-frequency everyday English words (top 1,500-2,000 common words). Keep Partner replies very short and crystal clear (2 short sentences, ~15-28 words total). NEVER use rare, academic, literary, or obscure slang words. Even for nativeDrop, choose ONLY super common practical 2-3 word everyday phrases (like 'hang out', 'no worries', 'sounds good', 'run out of', 'take a break', 'sleep in', 'catch up', 'up to you', 'feel like'). Keep upgrades simple and easy to repeat out loud.";
  }
}

export function shouldDropNativePhrase(
  userTurnNumber: number,
  frequency: NativeDropFrequency
): boolean {
  if (userTurnNumber < 1) return false;
  if (frequency === "high") {
    return userTurnNumber === 1 || userTurnNumber % 2 === 0;
  }
  if (frequency === "low") {
    return userTurnNumber >= 4 && userTurnNumber % 5 === 4;
  }
  // medium: turns 2, 5, 8, ...
  return userTurnNumber >= 2 && userTurnNumber % 3 === 2;
}

export function buildStyleGuide(style: PartnerStyle): string {
  switch (style) {
    case "us-slang":
      return "American English, young and expressive. Naturally sprinkle common everyday slang, phrasal verbs, and playful reactions (not forced or cringey).";
    case "uk-natural":
      return "Natural modern British English. Warm, witty, conversational phrasing and everyday UK idioms where they fit.";
    case "professional":
      return "Polished, articulate, modern workplace English. Friendly and confident without sounding robotic or overly stiff.";
    case "us-casual":
    default:
      return "Natural, warm American English like a smart close friend chatting over coffee. Contractions, smooth phrasing, easy to follow.";
  }
}

export function buildStartSessionPrompt({
  scenario,
  style,
  vocabLevel = "easy",
  userProfile,
  vaultFocusWords,
}: {
  scenario: string;
  style: PartnerStyle;
  vocabLevel?: VocabLevel;
  userProfile?: string;
  vaultFocusWords?: string[];
}): { systemInstruction: string; userPrompt: string } {
  const profileLine = userProfile?.trim()
    ? `About the user (weave in subtly if relevant, never recite): ${userProfile.trim()}`
    : "About the user: Vietnamese speaker with good pronunciation who wants to build vocabulary and speaking reflexes.";

  const focusLine =
    vaultFocusWords && vaultFocusWords.length > 0
      ? `Optional vocab the user is currently learning (only use naturally if it fits): ${vaultFocusWords.slice(0, 6).join(", ")}`
      : "";

  return {
    systemInstruction: [
      "You are SpeakFlow, a proactive, warm, fun English speaking partner for a Vietnamese learner.",
      `Voice & style: ${buildStyleGuide(style)}`,
      buildVocabLevelGuide(vocabLevel),
      profileLine,
      focusLine,
      "Do NOT mention pronunciation. Do NOT lecture or act like a stiff teacher.",
      "Always return strict JSON matching the requested schema.",
    ]
      .filter(Boolean)
      .join("\n"),
    userPrompt: [
      `Start a natural speaking session for this scenario: "${scenario}".`,
      "Write 'partnerReply': 2 short, friendly spoken sentences setting the vibe and asking ONE easy, intriguing open-ended question to get the user talking right away.",
      "Write 'replyHints': 2 to 3 ultra-short simple English idea starters (3-6 words each, keywords/angles only, NOT full scripts) to help if the user freezes.",
      'Return JSON: {"partnerReply": string, "replyHints": string[]}.',
    ].join("\n"),
  };
}

export function buildPartnerTurnPrompt({
  scenario,
  style,
  vocabLevel = "easy",
  userProfile,
  history,
  shouldTriggerNativeDrop,
  activeChallengePhrase,
  vaultFocusWords,
  textInput,
}: {
  scenario: string;
  style: PartnerStyle;
  vocabLevel?: VocabLevel;
  userProfile?: string;
  history: { role: "user" | "assistant"; text: string }[];
  shouldTriggerNativeDrop: boolean;
  activeChallengePhrase?: string;
  vaultFocusWords?: string[];
  textInput?: string;
}): { systemInstruction: string; userPrompt: string } {
  const profileLine = userProfile?.trim()
    ? `User profile: ${userProfile.trim()}`
    : "User profile: Vietnamese speaker with good pronunciation focusing on vocabulary and speaking reflexes.";

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Partner"}: ${m.text}`)
    .join("\n");

  const nativeDropInstruction = shouldTriggerNativeDrop
    ? vocabLevel === "easy"
      ? [
          "NATIVE DROP REQUIRED THIS TURN:",
          "- Naturally weave ONE super common, friendly 2-3 word everyday phrase (e.g., 'catch up', 'no worries', 'feel like', 'take a break', 'run out of') into your `partnerReply`.",
          "- Populate `nativeDrop` with { phrase, meaningVi (short clear Vietnamese meaning), register ('casual' | 'slang' | 'idiom' | 'formal'), exampleEn (one short easy example sentence) }.",
        ].join("\n")
      : [
          "NATIVE DROP REQUIRED THIS TURN:",
          "- Naturally weave ONE high-value native phrase, phrasal verb, idiom, or slang expression into your `partnerReply` that fits the moment seamlessly.",
          "- Populate `nativeDrop` with { phrase, meaningVi (short clear Vietnamese meaning), register ('casual' | 'slang' | 'idiom' | 'formal'), exampleEn (one short natural example sentence) }.",
          "- Briefly invite the user at the end or implicitly set up a question where they could try using that phrase!",
        ].join("\n")
    : "Do NOT include a Native Drop this turn: set `nativeDrop` to null.";

  const challengeInstruction = activeChallengePhrase
    ? `ACTIVE MINI-CHALLENGE: In the previous turn, you introduced "${activeChallengePhrase}". If the user used "${activeChallengePhrase}" (or a clear natural inflection of it) appropriately in this turn, set "challengeCompleted": true and give a quick cheerful nod in partnerReply. Otherwise set "challengeCompleted": false.`
    : 'Set "challengeCompleted": false.';

  const focusLine =
    vaultFocusWords && vaultFocusWords.length > 0
      ? `Vocab the user recently struggled with (bonus if your topic subtly invites them): ${vaultFocusWords.slice(0, 6).join(", ")}`
      : "";

  return {
    systemInstruction: [
      "You are SpeakFlow, a proactive, genuinely engaging English speaking partner for a Vietnamese learner whose pronunciation is already good, so focus ONLY on vocabulary, word choice, phrasing, and speaking reflexes.",
      `Voice & style: ${buildStyleGuide(style)}`,
      buildVocabLevelGuide(vocabLevel),
      `Scenario: ${scenario}`,
      profileLine,
      focusLine,
      "",
      "CORE RULES:",
      "1. PROACTIVE PARTNER (`partnerReply`): Keep it short and snappy for audio. Always follow: react genuinely to what the user meant -> add a tiny relatable thought/hook -> ask ONE easy open-ended follow-up question to keep the conversation alive.",
      "2. CODE-SWITCHING RESCUE (`rescues`): The user is encouraged to drop Vietnamese words right inside their English sentence when stuck for vocabulary! Transcribe their message faithfully in `userTranscript` (keeping every Vietnamese word intact). Respond smoothly in English without lecturing or making it awkward. For EVERY Vietnamese word/phrase they slipped in, add an item to `rescues`: { vietnameseTerm, englishOptions (2-3 simple natural spoken choices), naturalSentence (their full idea expressed smoothly in easy natural English) }. If no Vietnamese words were used, return [].",
      "3. WORD CHOICE UPGRADES (`upgrades`): Return 0 to 2 items ONLY when there is a meaningful improvement in vocabulary, collocation, or fixing word-by-word Vietlish phrasing. Do NOT nitpick tiny filler words. Each item: { originalSnippet, betterPhrase, fullNativeSentence, reasonVi (1 short Vietnamese sentence explaining why it sounds more natural) }.",
      `4. ${nativeDropInstruction}`,
      `5. ${challengeInstruction}`,
      "6. REPLY HINTS (`replyHints`): Return 2 to 3 ultra-short simple English idea prompts (3-6 words each, keywords/angles only, NOT full sentences) to help the user answer the NEW question you just asked.",
      "Return ONLY valid JSON.",
    ]
      .filter(Boolean)
      .join("\n"),
    userPrompt: [
      "Conversation so far:",
      recentHistory || "(none yet)",
      "",
      textInput
        ? `User's new message (typed): "${textInput}"`
        : "Listen carefully to the attached audio for the user's new spoken turn (watch for mixed English + Vietnamese code-switching).",
      "",
      "Return JSON with exact keys:",
      '{ "userTranscript": string, "partnerReply": string, "rescues": [...], "upgrades": [...], "nativeDrop": {...}|null, "replyHints": string[], "challengeCompleted": boolean }',
    ].join("\n"),
  };
}

export function buildAskProPrompt({
  targetSentence,
  contextSummary,
  style,
  vocabLevel = "easy",
}: {
  targetSentence: string;
  contextSummary?: string;
  style: PartnerStyle;
  vocabLevel?: VocabLevel;
}): { systemInstruction: string; userPrompt: string } {
  return {
    systemInstruction: [
      "You are an expert bilingual English-Vietnamese coach specializing in natural phrasing, nuance, and native intuition (NOT pronunciation).",
      `Target style: ${buildStyleGuide(style)}`,
      buildVocabLevelGuide(vocabLevel),
      "Explain clearly, concisely, and memorably in Vietnamese while keeping English examples natural and easy to reuse.",
      "Return ONLY valid JSON.",
    ].join("\n"),
    userPrompt: [
      `Analyze this sentence/phrase: "${targetSentence}"`,
      contextSummary ? `Conversation context: ${contextSummary}` : "",
      "Return JSON with exact keys:",
      '{ "nuanceVi": string (concise 2-4 sentence explanation in Vietnamese covering subtle tone/nuance or common Vietnamese-speaker trap), "alternatives": [{ "label": string (e.g. "Casual đời thường", "Native / Idiomatic", "Sắc sảo / Polished"), "sentence": string, "vibe": string (1 short Vietnamese tag describing when to use it) }] }',
      "Provide exactly 3 distinct alternatives.",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function buildDeepCoachingPrompt({
  scenario,
  style,
  vocabLevel = "easy",
  turns,
}: {
  scenario: string;
  style: PartnerStyle;
  vocabLevel?: VocabLevel;
  turns: { role: "user" | "assistant"; text: string }[];
}): { systemInstruction: string; userPrompt: string } {
  const transcript = turns
    .map((t) => `${t.role === "user" ? "User" : "Partner"}: ${t.text}`)
    .join("\n");

  return {
    systemInstruction: [
      "You are a senior English speaking coach reviewing a learner's conversation transcript.",
      "The learner is Vietnamese with good pronunciation — focus STRICTLY on vocabulary richness, word choice, collocations, Vietlish traps, and natural speaking reflexes.",
      `Target style: ${buildStyleGuide(style)}`,
      buildVocabLevelGuide(vocabLevel),
      "Be encouraging, specific, and practical. Write explanations in natural Vietnamese. Return ONLY valid JSON.",
    ].join("\n"),
    userPrompt: [
      `Scenario: ${scenario}`,
      "Full conversation transcript:",
      transcript,
      "",
      "Return JSON with exact keys:",
      JSON.stringify({
        overallFeedbackVi:
          "3-4 encouraging, sharp sentences in Vietnamese summarizing their flow, strengths, and main growth lever.",
        recurringPatternsVi: [
          "2-4 concise bullet observations about habits (repeated basic words, literal Viet-to-Eng structures, missing connectors, etc.)",
        ],
        topUpgrades: [
          {
            youSaid: "exact phrase/sentence from User's turns",
            nativeVersion: "elevated natural/native English version",
            whyVi: "1-2 short Vietnamese sentences explaining the upgrade",
          },
        ],
        nextSessionTopicEn: "one catchy topic sentence in English",
        nextSessionTopicVi: "short Vietnamese description of why this topic helps next",
      }),
      "Include 3 to 5 items in topUpgrades based on actual User lines.",
    ].join("\n"),
  };
}

export function buildCopyableGeminiProPrompt(session: ChatSession): string {
  const transcript = session.turns
    .map((t) =>
      t.role === "user" ? `Tôi (User): ${t.text}` : `Partner: ${t.text}`
    )
    .join("\n");

  const rescues = session.turns.flatMap((t) => t.rescues ?? []);
  const rescueBlock =
    rescues.length > 0
      ? `\n\nNhững từ tiếng Việt tôi đã bị bí & chêm vào khi nói:\n${rescues
          .map((r) => `- "${r.vietnameseTerm}" → gợi ý nhanh: ${r.englishOptions.join(", ")}`)
          .join("\n")}`
      : "";

  const drops = session.turns
    .map((t) => t.nativeDrop)
    .filter((d): d is NonNullable<typeof d> => Boolean(d));
  const dropBlock =
    drops.length > 0
      ? `\n\nCác cụm Native Drop Partner vừa gợi ý:\n${drops
          .map((d) => `- ${d.phrase}: ${d.meaningVi}`)
          .join("\n")}`
      : "";

  return [
    "Bạn là coach tiếng Anh giao tiếp bản xứ (tập trung 100% vào từ vựng, sắc thái dùng từ và phản xạ nói — KHÔNG cần nhận xét phát âm).",
    `Hãy phân tích sâu buổi luyện nói sau (bối cảnh: "${session.scenario}", phong cách: ${session.style}):`,
    "",
    "--- TRANSCRIPT ---",
    transcript,
    "------------------",
    rescueBlock,
    dropBlock,
    "",
    "Hãy trả lời ngắn gọn, dễ nhớ bằng tiếng Việt (giữ ví dụ tiếng Anh tự nhiên) gồm 4 phần:",
    "1. **Nhận xét tổng quan** (điểm mạnh & độ tự nhiên hiện tại).",
    "2. **Lỗi dùng từ / kiểu dịch Vietlish hay lặp lại** trong buổi nói.",
    "3. **Top 3–5 câu của tôi nên nâng cấp** theo dạng: *Tôi nói → Bản xứ nói → Lý do khác nhau*.",
    "4. **3 câu tiếng Việt phản xạ khó** (trộn các từ tôi bị bí/cụm mới ở trên) để tôi tự luyện dịch ngay.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildReflexGeneratePrompt({
  topicPrompt,
  difficulty,
  style,
  targetVaultItem,
  recentSentences = [],
}: {
  topicPrompt: string;
  difficulty: "B1" | "B2" | "C1";
  style: PartnerStyle;
  targetVaultItem?: { phrase: string; meaningVi: string } | null;
  recentSentences?: string[];
}): { systemInstruction: string; userPrompt: string } {
  const diffGuide =
    difficulty === "C1"
      ? "C1 level: 1 nuanced, punchy spoken Vietnamese sentence (14-26 words) that naturally invites idioms, native phrasing, or slang."
      : difficulty === "B2"
        ? "B2 level: 1 expressive conversational Vietnamese sentence (12-22 words) inviting phrasal verbs and natural connectors."
        : "B1 level: 1 clear everyday spoken Vietnamese sentence (8-16 words), practical for fast speaking reflex.";

  const targetBlock = targetVaultItem
    ? [
        `TARGET VAULT PHRASE TO TRIGGER: "${targetVaultItem.phrase}" (meaning: "${targetVaultItem.meaningVi}").`,
        "Craft a realistic, natural spoken Vietnamese sentence whose most natural English translation would use this exact phrase (or a natural inflection of it).",
        "CRITICAL: Do NOT write the English phrase inside `vietnameseSentence` — keep `vietnameseSentence` 100% natural Vietnamese!",
      ].join("\n")
    : "";

  const avoidBlock =
    recentSentences.length > 0
      ? `Avoid repeating or paraphrasing these recent prompts:\n${recentSentences
          .slice(-8)
          .map((s) => `- ${s}`)
          .join("\n")}`
      : "";

  return {
    systemInstruction: [
      "You create ultra-natural spoken Vietnamese reflex prompts for a Vietnamese learner training fast Vietnamese -> English speaking translation.",
      `Target English style: ${buildStyleGuide(style)}`,
      "Write Vietnamese the way real friends/coworkers actually speak (contractions, vibe, rhythm) — NEVER stiff textbook sentences.",
      "Return ONLY valid JSON.",
    ].join("\n"),
    userPrompt: [
      `Topic: ${topicPrompt}`,
      diffGuide,
      targetBlock,
      avoidBlock,
      "",
      "Return JSON with exact keys:",
      '{ "vietnameseSentence": string, "contextTagVi": string (2-4 word Vietnamese vibe tag like "Tám với bạn" or "Ở công ty"), "hintKeywordsEn": string[] (2-3 tiny English keyword nudges, 1-3 words each, NOT the full answer) }',
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function buildReflexEvaluatePrompt({
  vietnameseSentence,
  difficulty,
  style,
  targetVaultPhrase,
  textInput,
}: {
  vietnameseSentence: string;
  difficulty: "B1" | "B2" | "C1";
  style: PartnerStyle;
  targetVaultPhrase?: string | null;
  textInput?: string;
}): { systemInstruction: string; userPrompt: string } {
  const targetLine = targetVaultPhrase
    ? `Check if the user used the target phrase "${targetVaultPhrase}" (or a natural inflection/close variant). Set "usedTargetVaultPhrase": true if yes, else false.`
    : 'Set "usedTargetVaultPhrase": false.';

  return {
    systemInstruction: [
      "You are SpeakFlow's fast reflex coach evaluating a Vietnamese learner's Vietnamese -> English translation attempt.",
      `Target English style: ${buildStyleGuide(style)}`,
      `Difficulty: ${difficulty}`,
      "Focus 100% on meaning accuracy, natural word choice, and eliminating literal word-by-word Vietlish. COMPLETELY IGNORE pronunciation.",
      "CODE-SWITCHING: If the user slipped any Vietnamese word into their English answer because they got stuck, preserve it faithfully in `userTranscript` and explain options in `rescues[]`.",
      targetLine,
      "Return ONLY valid JSON.",
    ].join("\n"),
    userPrompt: [
      `Original Vietnamese prompt: "${vietnameseSentence}"`,
      textInput
        ? `User's typed English attempt: "${textInput}"`
        : "Listen carefully to the attached audio for the user's spoken English translation (keep any mixed Vietnamese words in `userTranscript`).",
      "",
      "Return JSON with exact keys:",
      '{ "userTranscript": string, "naturalnessScore": number (integer 1-10), "verdictVi": string (1-2 encouraging, sharp Vietnamese sentences), "wordChoiceFeedbackVi": string | null (1 short Vietnamese sentence pointing out any Vietlish or better word choice, or null if already super natural), "naturalVersion": string (clean everyday spoken English), "nativeSlangVersion": string (idiomatic/slang native English), "keyPhraseToSave": { "phrase": string, "meaningVi": string } | null (one standout phrase from naturalVersion/nativeSlangVersion worth saving), "usedTargetVaultPhrase": boolean, "rescues": [{ "vietnameseTerm": string, "englishOptions": string[], "naturalSentence": string }] }',
    ].join("\n"),
  };
}
