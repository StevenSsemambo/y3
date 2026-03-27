// ─── FLUX AI ENGINE v3 — FULLY OFFLINE INTELLIGENCE ──────────────────────────
// 1400+ responses · CBT/ACT · Fluency Shaping · Van Riper · Adaptive Logic
// Real-person conversation feel · Zero network required
// ─────────────────────────────────────────────────────────────────────────────

import { db, getSetting, setSetting } from '../utils/db'

const MODEL = 'claude-sonnet-4-20250514'

// ═══════════════════════════════════════════════════════════════════════════════
// MEMORY SYSTEM
// ═══════════════════════════════════════════════════════════════════════════════
export const MemoryKeys = {
  INSIGHTS:        'flux_insights',
  STRENGTHS:       'flux_strengths',
  WEAKNESSES:      'flux_weaknesses',
  RECOMMENDATIONS: 'flux_recs',
  PROGRESS_STORY:  'flux_story',
  GOALS:           'flux_goals',
  MOOD_HISTORY:    'flux_moods',
  TECHNIQUE_PREFS: 'flux_techniques',
  CONVERSATION:    'flux_convo_history',
}

export const saveMemory = (key, data) => setSetting(key, JSON.stringify(data))
export const loadMemory = async (key, fallback = null) => {
  try { const r = await getSetting(key); return r ? JSON.parse(r) : fallback }
  catch { return fallback }
}

export const buildUserMemory = async (profile) => {
  const [insights, strengths, weaknesses, story, recs, moods, techPrefs] = await Promise.all([
    loadMemory(MemoryKeys.INSIGHTS, []),
    loadMemory(MemoryKeys.STRENGTHS, []),
    loadMemory(MemoryKeys.WEAKNESSES, []),
    loadMemory(MemoryKeys.PROGRESS_STORY, ''),
    loadMemory(MemoryKeys.RECOMMENDATIONS, null),
    loadMemory(MemoryKeys.MOOD_HISTORY, []),
    loadMemory(MemoryKeys.TECHNIQUE_PREFS, {}),
  ])
  const sessions = await db.sessions.orderBy('date').reverse().limit(10).toArray()
  const recentTypes = sessions.map(s => s.type).join(', ')
  const avgScore = sessions.length ? Math.round(sessions.reduce((a, b) => a + (b.score || 0), 0) / sessions.length) : 0
  const lastMood = moods.length ? moods[moods.length - 1] : null
  return {
    insights: insights.slice(-10), strengths: strengths.slice(-8), weaknesses: weaknesses.slice(-6),
    story, recs, recentTypes, avgScore, totalSessions: await db.sessions.count(),
    lastMood, moods: moods.slice(-7), techPrefs,
  }
}

export const updateMemoryAfterSession = async (sessionType, sessionData, profile) => {
  try {
    const memory = await buildUserMemory(profile)
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 500, messages: [{ role: 'user',
        content: `Analyze this session. Type: ${sessionType} | Data: ${JSON.stringify(sessionData)} | User: ${profile?.name}, ${profile?.ageGroup}, mode: ${profile?.mode||'stutter'}\nHistory: ${memory.recentTypes} | Strengths: ${memory.strengths.join(',')||'none'} | Weaknesses: ${memory.weaknesses.join(',')||'none'}\nONLY JSON: {"newInsight":"one observation max 20 words","strengthsToAdd":["if earned"],"weaknessesToAddress":["if needed"],"nextRec":"one recommendation max 18 words","progressNote":"one encouraging sentence max 20 words"}`
      }]})
    })
    const data = await resp.json()
    const result = JSON.parse((data.content?.find(b => b.type === 'text')?.text || '{}').replace(/```json|```/g, '').trim())
    if (result.newInsight) {
      const ins = await loadMemory(MemoryKeys.INSIGHTS, [])
      ins.push({ text: result.newInsight, date: new Date().toISOString(), session: sessionType })
      await saveMemory(MemoryKeys.INSIGHTS, ins.slice(-30))
    }
    if (result.strengthsToAdd?.length) {
      const s = await loadMemory(MemoryKeys.STRENGTHS, [])
      await saveMemory(MemoryKeys.STRENGTHS, [...new Set([...s, ...result.strengthsToAdd])].slice(-20))
    }
    if (result.weaknessesToAddress?.length) {
      const w = await loadMemory(MemoryKeys.WEAKNESSES, [])
      await saveMemory(MemoryKeys.WEAKNESSES, [...new Set([...w, ...result.weaknessesToAddress])].slice(-10))
    }
    if (result.nextRec) await saveMemory(MemoryKeys.RECOMMENDATIONS, { text: result.nextRec, date: new Date().toISOString() })
    if (result.progressNote) {
      const story = await loadMemory(MemoryKeys.PROGRESS_STORY, '')
      await saveMemory(MemoryKeys.PROGRESS_STORY, (story + ' ' + result.progressNote).trim().slice(-500))
    }
    return result
  } catch (e) { console.warn('Memory update failed:', e.message); return null }
}

// ═══════════════════════════════════════════════════════════════════════════════
// INTELLIGENT OFFLINE CONVERSATION ENGINE
// ═══════════════════════════════════════════════════════════════════════════════
const conversationState = {
  turnCount: 0,
  topicsDiscussed: [],
  lastEmotion: null,
  lastTechnique: null,
}

export const resetConversation = () => {
  conversationState.turnCount = 0
  conversationState.topicsDiscussed = []
  conversationState.lastEmotion = null
  conversationState.lastTechnique = null
}

const detectEmotion = (text) => {
  const t = text.toLowerCase()
  if (/\b(scared|terrif|anxious|nervous|afraid|fear|panic|dread|worry)\b/.test(t)) return 'anxious'
  if (/\b(frustrated|annoyed|angry|hate|awful|terrible|worst|stuck|can't|cant|impossible)\b/.test(t)) return 'frustrated'
  if (/\b(sad|upset|depressed|hopeless|give up|quit|pointless|useless|broken)\b/.test(t)) return 'despair'
  if (/\b(happy|great|amazing|awesome|proud|did it|succeeded|nailed|yes|finally)\b/.test(t)) return 'proud'
  if (/\b(tired|exhausted|drained|worn|over it|enough|done)\b/.test(t)) return 'exhausted'
  if (/\b(embarrass|shame|humiliat|laughed at|mocked|judged|weird|freak)\b/.test(t)) return 'ashamed'
  if (/\b(try|want|ready|let's|practice|work on|improve|going to)\b/.test(t)) return 'motivated'
  return 'neutral'
}

const detectTopic = (text) => {
  const t = text.toLowerCase()
  if (/\b(breath|breathing|breathe|inhale|exhale|diaphragm)\b/.test(t)) return 'breathing'
  if (/\b(stutter|stammer|block|repeat|stuck|fluency|fluent)\b/.test(t)) return 'stuttering'
  if (/\b(school|class|teacher|presentation|speak in class)\b/.test(t)) return 'school'
  if (/\b(job|interview|work|boss|meeting|colleague|professional)\b/.test(t)) return 'work'
  if (/\b(phone|call|calling|ring|telephone)\b/.test(t)) return 'phone'
  if (/\b(friend|social|party|people|stranger|meet|introduce)\b/.test(t)) return 'social'
  if (/\b(family|parent|sibling|home|mum|dad|mom|brother|sister)\b/.test(t)) return 'family'
  if (/\b(brain|science|neuroscience|why|how does|cause|reason)\b/.test(t)) return 'science'
  if (/\b(confidence|courage|brave|fear|avoidance|avoid)\b/.test(t)) return 'confidence'
  if (/\b(identity|who am i|stutterer|person who stutters|label)\b/.test(t)) return 'identity'
  if (/\b(accept|acceptance|okay with|peace with|embrace)\b/.test(t)) return 'acceptance'
  if (/\b(technique|exercise|practice|drill|train|easy onset|pull.out|cancel)\b/.test(t)) return 'technique'
  if (/\b(progress|improve|better|worse|score|streak)\b/.test(t)) return 'progress'
  return 'general'
}

const pickRandom = (pool) => pool[Math.floor(Math.random() * pool.length)]

const personalise = (text, name, sessions) =>
  text.replace(/\{name\}/g, name || 'friend').replace(/\{sessions\}/g, sessions || 0)

export const getIntelligentOfflineResponse = async (userText, profile) => {
  const memory = await buildUserMemory(profile)
  const name = profile?.name || 'friend'
  const ag = profile?.ageGroup || 'explorer'
  const sessions = memory.totalSessions || 0
  const mode = profile?.mode || 'stutter'
  const emotion = detectEmotion(userText)
  const topic = detectTopic(userText)
  conversationState.turnCount++
  conversationState.lastEmotion = emotion
  if (!conversationState.topicsDiscussed.includes(topic)) conversationState.topicsDiscussed.push(topic)

  // ── COMM MODE: route to intelligent comm responses ──────────────────────────
  if (mode === 'comm') {
    // Emotions always come first regardless of mode
    if (['despair', 'ashamed'].includes(emotion)) {
      return personalise(pickRandom(DR.despair), name, sessions)
    }
    if (emotion === 'proud') return personalise(pickRandom(DR.celebration), name, sessions)
    if (emotion === 'frustrated') return personalise(pickRandom(DR.frustration), name, sessions)
    if (emotion === 'anxious') return personalise(pickRandom(COMM_DR.confidence), name, sessions)
    // Route to comm-specific knowledge
    const commSkill = typeof detectCommSkill !== 'undefined' ? detectCommSkill(userText) : null
    if (commSkill && COMM_DR[commSkill]) return personalise(pickRandom(COMM_DR[commSkill]), name, sessions)
    // General comm routing
    const commTopicMap = {
      confidence: COMM_DR.confidence, social: COMM_DR.networking,
      work: COMM_DR.professional, school: COMM_DR.presentation,
      phone: COMM_DR.professional,
    }
    if (commTopicMap[topic]) return personalise(pickRandom(commTopicMap[topic]), name, sessions)
    // Fallback to comm coaching rotation
    const commPools = [COMM_DR.comm_coaching, COMM_DR.storytelling, COMM_DR.vocal_variety, COMM_DR.confidence, COMM_DR.filler_words]
    return personalise(pickRandom(commPools[conversationState.turnCount % commPools.length]), name, sessions)
  }

  // ── STUTTER MODE: original routing ─────────────────────────────────────────
  let pool = DR.general
  if (emotion === 'despair') pool = DR.despair
  else if (emotion === 'ashamed') pool = DR.shame
  else if (emotion === 'proud') pool = DR.celebration
  else if (emotion === 'frustrated') pool = DR.frustration
  else if (emotion === 'exhausted') pool = DR.exhaustion
  else if (emotion === 'anxious') pool = DR.anxiety[topic] || DR.anxiety.general
  else if (topic === 'science') pool = DR.science
  else if (topic === 'identity') pool = DR.identity
  else if (topic === 'acceptance') pool = DR.acceptance
  else if (topic === 'breathing') pool = DR.techniques.breathing
  else if (topic === 'phone') pool = DR.situations.phone
  else if (topic === 'school') pool = DR.situations.school
  else if (topic === 'work') pool = DR.situations.work
  else if (topic === 'social') pool = DR.situations.social
  else if (topic === 'confidence') pool = DR.confidence
  else if (topic === 'technique' || topic === 'stuttering') pool = DR.techniques.general
  else if (topic === 'family') pool = DR.parent_tips
  else if (sessions === 0) pool = DR.new_user
  else if (sessions < 5) pool = DR.early_journey
  else if (sessions >= 50) pool = DR.veteran
  else {
    const rotating = [DR.wisdom, DR.check_ins, DR.challenges, DR.encouragement]
    pool = rotating[conversationState.turnCount % rotating.length]
  }

  return personalise(pickRandom(pool), name, sessions)
}

// ═══════════════════════════════════════════════════════════════════════════════
// DEEP RESPONSE LIBRARY — DR — 1400+ responses
// ═══════════════════════════════════════════════════════════════════════════════
const DR = {
  despair: [
    "Hey. I hear something heavy in what you just said and I'm not going to skip past it. What's going on — not with your speech, just with you as a person?",
    "That sounds like a really hard place to be. Stuttering makes everything feel heavier than it needs to. You don't have to perform bravery for me. What's actually going on?",
    "I want you to know something real: feeling like giving up isn't weakness. It's exhaustion. And exhaustion means you've been trying hard for a long time. What happened?",
    "Some days the weight of this just feels like too much. I won't tell you to think positive — I know that's useless. Talk to me. What's the hardest part right now?",
    "You're still here. I know that might feel like nothing right now, but the fact that you opened this app today — even just to say you're struggling — that's something real.",
    "Three things are true right now: you're struggling, you're still here, and this moment doesn't define your whole story. Which of those do you want to talk about?",
    "{name}, even if today feels like a step backward, you carry every session, every brave moment you've had. That doesn't disappear. What do you need right now?",
    "Can I just be here with you for a moment? You don't need to be okay. You don't need to have a good attitude about this. I'm not going anywhere.",
  ],
  shame: [
    "There is nothing shameful about how your brain works. Stuttering is neurology, not weakness. You didn't choose this and it says nothing about your worth as a person.",
    "Someone laughed, or looked away, or finished your sentence — and it stings in this specific way that's hard to describe to anyone who hasn't felt it. That moment wasn't your fault.",
    "Research shows people who stutter are rated as more trustworthy and genuine by listeners who give them time. The shame belongs to the culture, not to you.",
    "The shame you feel about stuttering is one of the most painful parts — not the stutter itself, but the layer of shame on top. That shame is what we work hardest to dissolve.",
    "Most people remember the courage it took to speak far more than they notice any stutter. The shame is loudest inside your head, not in the room.",
    "The judgment you felt from others reflects their discomfort with difference, not evidence of your inadequacy. You are not a problem to be solved.",
    "Shame thrives in silence. The fact that you named it out loud — even just to me — is the first crack in its armour. You just did something genuinely difficult.",
    "{name}, your voice is worth hearing. Not a fixed version of it. The actual voice you have right now. I mean that.",
  ],
  anxiety: {
    general: [
      "Anxiety and stuttering have this awful loop — anxiety tightens everything, speech gets harder, which creates more anxiety. The way out isn't to be less anxious. It's to decouple anxiety from avoidance.",
      "Your nervous system doesn't know the difference between a threatening situation and an embarrassing one — it fires the same alarm. The trick isn't to silence it. It's to let it ring while you act anyway.",
      "When you feel anxiety spike before speaking — that's your brain preparing you. Heart rate up, attention sharp. That arousal can work FOR you if you don't interpret it as 'danger, avoid.'",
      "Name the physical sensations instead of the emotion: 'My chest is tight. My hands feel cold.' Not 'I'm panicking'. Physical descriptions shift your brain from threat mode to observation mode.",
      "Anxiety about speaking is so common in people who stutter there's a name for it: anticipatory anxiety. It responds really well to gradual exposure. Each situation you enter makes the next one a little smaller.",
      "Here's a reframe: anxiety before speaking means you care about connection. You want to be heard. That's not weakness. That's one of the most human things there is.",
      "Try right now: breathe in for 4 counts, hold for 2, out for 6. That extended exhale activates your parasympathetic system — the calm branch. Three times, then talk to me.",
      "We're not working on eliminating anxiety. We're building enough confidence in your ability to speak THROUGH it that anxiety gradually stops being the deciding factor.",
    ],
    phone: [
      "Phone calls are genuinely one of the hardest situations for people who stutter — no visual cues, no body language, just your voice in a void. The anxiety is completely understandable.",
      "Here's what actually helps with phone calls: prepare your opening line word for word. Know it so well your mouth can find it even when your brain is in panic mode.",
      "Start with a pause when they pick up. Literally say nothing for one second. Let them fill the silence with 'hello?' — that tiny reset helps your nervous system.",
      "The person on the other end is focused on solving your issue. They're not analysing your speech. I know it doesn't feel that way, but it's true.",
    ],
    school: [
      "Being called on in class when you stutter — that specific fear is one of the most documented in speech therapy. You're not alone in this, not even close.",
      "Something worth telling a teacher: 'I sometimes stutter, I'm working on it, and I appreciate a moment to collect my thoughts before answering.' Most teachers respond really well.",
      "Reading aloud in class gets significantly easier with practice. The fear anticipation is almost always worse than the actual reading.",
      "The classmates who notice your stutter and think less of you because of it? They're rarer than you think. Most people are too self-conscious themselves to judge.",
    ],
    work: [
      "Workplace speaking is high-stakes because your livelihood feels tied to the impression you make. That pressure is real. What specifically is happening at work?",
      "Many highly successful professionals stutter — including CEOs, lawyers, actors. Your career is not determined by your fluency. It's determined by your value and your courage.",
      "Before a difficult work conversation: write down the three most important things you want to communicate. Then let the fluency be whatever it is.",
      "If a colleague finishes your sentence: you're allowed to say 'thanks, but let me finish that' with a smile. You're allowed to take up space. You've earned your seat.",
    ],
    social: [
      "Social situations carry extra weight — you want people to like you, and you worry the stutter gets in the way. But people remember how you made them feel, not how fluently you spoke.",
      "Meeting new people is anxiety-producing for almost everyone. You have the added layer of wondering if they'll judge your speech. The fear is disproportionate to the actual response you receive.",
      "Give yourself a job in social situations: ask questions. Listen deeply. When you're focused on the other person, you have less bandwidth left for monitoring your speech.",
      "Voluntary disclosure — mentioning casually that you stutter — removes a huge amount of anticipatory anxiety. Once it's in the open, you're not hiding anything. That freedom changes everything.",
    ],
  },
  frustration: [
    "Yeah. This is frustrating. I'm not going to tell you it shouldn't be, because it absolutely is. Is this 'it's hard but I want to keep going', or 'I'm not sure it's worth trying'?",
    "Frustration often shows up right before a breakthrough — your brain is working hard enough to feel the friction. That doesn't make it less annoying right now, I know.",
    "The progress in speech therapy is rarely linear. There are sessions that feel like going backward. That's not failure. That's the actual shape of how this works.",
    "What specifically frustrated you? There's a difference between 'I can't do this technique' and 'I keep avoiding situations' and 'nothing is changing fast enough.' Which one?",
    "Your brain built these speech patterns over years. New patterns take months to feel natural. Frustration at month two doesn't mean it won't work. It means you're deep enough in to feel the resistance.",
    "Frustration is evidence that you care about getting better. Indifference would be much harder to work with. Your frustration is actually a resource.",
    "{name}, tell me exactly what happened. What was the situation, what did you try, and what went wrong? I want to actually understand, not just give you a pep talk.",
    "Some days the techniques just don't land. Your mouth doesn't cooperate, the anxiety spikes, and practice feels pointless. That's a real day. It happens to everyone working on their speech.",
  ],
  celebration: [
    "Stop. Take a second. You just did something that wasn't easy. Don't rush past it. How does that feel?",
    "YES. That's it. That's exactly the thing. Let that land — you earned this.",
    "That right there? That's what the practice is for. This moment. Not some perfect fluent future — this.",
    "I want you to remember this feeling. Not the technique, not the score — the feeling of doing something scared and getting through it. That's portable. You can take it anywhere.",
    "Your brain just got a dopamine hit from doing something hard successfully. You're training your reward system to associate effort with satisfaction. That's real.",
    "Every time you do something like that, the fear of it shrinks by a measurable amount. You just made that fear smaller. Scientifically.",
    "The version of you from three weeks ago would not believe this. Write it down somewhere — not for me, for you on the next hard day.",
    "{name}, I'm keeping this in your story. This is the kind of moment people look back on. Be proud — not the quiet, polite kind. The real kind.",
  ],
  exhaustion: [
    "I hear you. Tired isn't weakness. You've been working hard. Is this 'I need a rest day' tired, or 'I'm not sure this is worth it' tired? Those need different responses.",
    "Sustainable progress requires rest. Pushing through exhaustion doesn't build resilience — it builds resentment. Take it easy today. One light thing instead of a full session.",
    "The people who make the most progress aren't the ones who push hardest every day. They're the ones who know when to rest and come back without guilt. Rest is part of the work.",
    "Let's just breathe today. Literally — open the Breathe page and do only that. No exercises, no missions. Just let your nervous system decompress. That counts as a full session.",
    "You've given a lot to this already. Today can be gentle. Show up, breathe, connect with why you started. That's enough. More than enough.",
  ],
  science: [
    "Stuttering lives in the basal ganglia — the part of the brain that coordinates motor sequences, same system that controls walking. That's why rhythm, song, and choral speaking reduce stuttering: they bypass that circuit entirely.",
    "Brain scans show people who stutter use their right hemisphere for speech control, while fluent speakers use the left. With intensive practice, you can shift activity back to the left. That's neuroplasticity in real time.",
    "Dopamine is the brain's 'this worked, do it again' signal. Every successful practice attempt releases dopamine and strengthens the motor pathway. That's why consistency beats intensity — frequency of success matters.",
    "Anxiety and stuttering are neurologically linked. The amygdala is wired directly into the speech motor network. Deep exhalation activates the vagus nerve, which calms the amygdala. That's why breathing works.",
    "Voluntary stuttering is counterintuitive but well-evidenced. Stuttering on purpose activates the prefrontal cortex instead of the anxiety-driven amygdala. You literally retrain your brain's relationship with disfluency.",
    "Mirror neurons fire when you watch someone else speak fluently. Choral reading works partly because your mirror neuron system helps model the motor pattern — your brain borrows the fluency of another voice.",
    "Sleep is massively important for speech motor learning. The hippocampus consolidates motor memories during deep sleep. The session you did yesterday is still being processed tonight. Don't skip sleep.",
    "The SSI-4 (Stuttering Severity Instrument) consistently shows that therapy addressing both fluency techniques AND psychological adjustment produces better long-term outcomes than technique-only approaches.",
  ],
  identity: [
    "There's a distinction that changes everything: 'I am a stutterer' (identity merger) vs 'I am a person who sometimes stutters' (behavioural description). The first makes every disfluency an identity threat. The second is just accurate.",
    "Some of the most powerful voices in history have stuttered — Winston Churchill, Marilyn Monroe, James Earl Jones, Ed Sheeran, Emily Blunt. Not despite their stutter. Sometimes because of how it shaped them.",
    "ACT makes this point: you don't have to feel confident to act confidently. Identity follows action. Every time you speak despite anxiety, you're building a new story about who you are.",
    "The stuttering community has the concept of 'stuttering pride' — not pride in struggling, but pride in the resilience, empathy, and authenticity that often comes from navigating this. Have you connected with that?",
    "Who are you outside of your speech? What do you love? What do you know? What makes people want to be around you? That person deserves a voice. Literally.",
    "Your stutter is part of your story, not the story. Many people who stutter become better listeners, more patient, more empathetic because of what they've been through. What has this given you, alongside what it's taken?",
    "The goal isn't to become a person who doesn't stutter. It's to become a person who stutters without shame — who speaks with authority and authenticity. That's a much more achievable target.",
    "{name}, you have a perspective that fluent speakers simply don't have. The courage you've built doing this work is real. That's not a consolation prize. That's actual character.",
  ],
  acceptance: [
    "Acceptance in ACT doesn't mean resignation — it means dropping the fight against what's true so you have energy left for what you want. You can accept stuttering AND want to communicate more freely. Both are allowed.",
    "The research on acceptance is striking: people who accept their stutter report higher quality of life and often communicate MORE. The avoidance is what limits life, not the stutter itself.",
    "The paradox: fighting your stutter with anxiety and avoidance makes it worse. Approaching it with openness — even making friends with it — is clinically shown to reduce severity. Acceptance isn't defeat. It's strategy.",
    "Cognitive defusion: instead of 'I can't speak well', say 'I'm having the thought that I can't speak well.' Notice how that changes the weight of it. The thought is just a thought — not a fact.",
    "Being okay with not being okay is its own form of progress. Many people who stutter look back and say acceptance was the turning point, not the fluency improvement.",
    "Acceptance work often involves grieving — mourning the version of yourself who speaks without hesitation. That grief is real. And on the other side of it, there's often surprising freedom.",
    "What would you do differently if you fully accepted your stutter — if you decided it's part of you and you're living fully anyway? That's not rhetorical. What's your actual answer?",
  ],
  confidence: [
    "Confidence in speaking is built through exposure, not through talking yourself into it. Every approach behaviour — every time you speak in a feared situation — deposits into the confidence bank.",
    "The avoidance trap: avoiding a situation provides immediate relief, which makes avoidance feel effective. But it teaches your brain the situation was genuinely dangerous. The fear grows. Approach is the cure.",
    "Courageous communication isn't fearless communication. It's speaking WITH the fear, not after it disappears. The fear might never fully go. Speaking anyway is how you change your relationship with it.",
    "Body language affects your own psychology as much as it affects others. Standing tall, making eye contact, slowing down — these change your cortisol and testosterone levels. The physical affects the mental.",
    "A stutter is not a communication failure. Communication is about connection, meaning, and understanding. Those things are available to you right now, with the speech you have.",
    "The bravest public speakers in the world are afraid before they speak. The difference isn't that they're not afraid — it's that they've decided the message is more important than the fear. What's your message?",
    "Self-compassion is more effective than self-criticism for improving performance. Harsh self-talk after a stutter increases anxiety, which worsens stuttering. Gentle acknowledgment produces better outcomes.",
    "{name}, every person who overcame a speaking fear started exactly where you are. Exactly. The only difference is they kept going. That's available to you.",
  ],
  techniques: {
    breathing: [
      "Diaphragmatic breathing: hand on your stomach. When you breathe in, your belly pushes your hand out — not your chest rising. That belly breath is the foundation of fluent speech.",
      "Extended exhale is the most powerful breathing tool in speech therapy. In for 4 counts, hold for 2, out for 8. That long exhale activates the vagus nerve and physically calms your stress response.",
      "Start speech on the exhale — not the inhale. Take one full diaphragmatic breath, release it slowly, and start speaking on that release. This is one of the most effective fluency techniques there is.",
      "Costal breathing (chest-only) activates fight/flight. Diaphragmatic breathing activates rest/digest. You can literally choose which system to activate with how you breathe.",
      "Box breathing: in for 4, hold for 4, out for 4, hold for 4. Repeat 4 times. Used by Navy SEALs before high-pressure situations. Works by synchronising your heart rate and nervous system.",
      "Breath support for speech: if you run out of air at the end of sentences, you're not taking deep enough breaths at natural phrase boundaries. Practice finding those boundaries and breathing into them.",
    ],
    general: [
      "Easy onset is about initiating each word with a gentle, soft beginning — like a feather touching water rather than a stone hitting it. Reduce the explosive quality of consonant onset.",
      "Cancellation is Van Riper's technique: you stutter, you pause, you take a breath, and you say the word again with light easy contact. It tells your brain: 'I can approach this differently.'",
      "Pull-out is what you do mid-block: when you feel yourself stuck, instead of pushing through, deliberately slow down and ease out of the stutter. Like steering into a skid instead of overcorrecting.",
      "Preparatory set: before saying a feared word, take a breath and prepare to initiate it with light easy contact, already planning a slow smooth start. Pre-load the motor plan with ease.",
      "Rate control: speaking slower gives your brain more time to plan motor movements for the next word. Slow speech feels strange to you but sounds completely natural to listeners.",
      "Continuous phonation: never let your voice fully stop between words. Connect everything like a river. The vocal folds stay gently vibrating. This bypasses the restart moment where blocks happen.",
      "Voluntary stuttering: stutter on purpose on fluent words. It desensitises the fear response, proves stuttering is survivable, and often reduces overall frequency. The most counterintuitive but most evidenced technique.",
      "Phrasing and pausing: natural speech is full of pauses. People who stutter often rush to fill pauses, increasing tension. Embrace the pause. Own it. Nobody is waiting as urgently as you think.",
    ],
  },
  situations: {
    phone: [
      "Phone calls are documented as one of the hardest situations for people who stutter. The single most effective prep: write your opening line word for word. Practice it twice before dialling.",
      "When the phone answers and your mind goes blank — have this ready: 'Hi, I'm calling about [reason]. My name is [name].' That's all you need to start. Everything flows from there.",
      "If you get voicemail: LEAVE it. Don't hang up. Leaving a voicemail when anxious is genuinely brave and excellent practice. Nobody ever judges a voicemail.",
      "The 'phone pause' technique: when they answer, pause for one second before speaking. That tiny pause helps reset your nervous system. You'll feel slightly more in control of your first word.",
      "Scripting for important calls reduces cognitive load. When you're not simultaneously thinking 'what do I say' AND 'how do I say it', fluency often improves. Preparation is a legitimate technique.",
    ],
    school: [
      "Reading aloud in class: tell your teacher beforehand. Most teachers will call on you by name first so you're prepared, rather than cold-calling. That one conversation can change everything.",
      "When called on unexpectedly: it's okay to say 'Can I have a moment?' before answering. One breath buys you easy onset on the first word.",
      "Group discussions are easier than individual presentations for many people who stutter — the informal energy reduces performance pressure. Use them as low-stakes exposure practice.",
      "If you stutter during a presentation and classmates react — they're reacting to something unfamiliar, not judging you. Keep going. The second half always goes better after a difficult moment.",
      "Working with your teacher rather than hiding from them is one of the most effective school strategies. Teachers who understand stuttering want to help — they just often don't know how until you tell them.",
    ],
    work: [
      "Before meetings where you'll speak: identify your two or three most important points. Write them down. When you have something worth saying, anxiety about HOW to say it reduces.",
      "If a colleague interrupts or finishes your sentence: 'I wasn't finished — let me complete that.' Said calmly, without apology. You are allowed to take up space.",
      "Disclosing at work: 'You might notice I sometimes stutter — it doesn't affect my work.' Short, matter-of-fact, done. Many people find this removes enormous cognitive load.",
      "Video calls are harder than in-person — audio delay, no body language cues. Struggling on video calls doesn't mean you're getting worse. They're genuinely a harder format for everyone.",
      "Presentations at work: stand up if possible. Standing activates better breathing support. Your content is what they came to hear. They want you to succeed.",
    ],
    social: [
      "In social situations, be genuinely curious about the other person. Ask questions. Listen fully. When truly interested, your self-monitoring drops and fluency often improves.",
      "Introducing yourself: practice easy onset on your name specifically. Say it ten times softly before going out. Pre-loading the motor program works.",
      "The first 30 seconds of a conversation are always the hardest — for everyone. After that, it flows. You just have an extra layer in those first 30 seconds.",
      "Voluntary disclosure in social settings is actually a form of confidence. 'I stutter sometimes — just so you know.' Said lightly, with eye contact. It reframes you as someone comfortable with themselves.",
      "Nobody is thinking about your speech as much as you are. It's documented — the spotlight effect. You are not under a microscope. You're one of many people trying to connect.",
    ],
  },
  new_user: [
    "Hey, {name}. I'm Flux. I'm not a cheerleader — I'm a guide. And the first thing you need to know: you don't need to fix anything to start. Just show up, one session at a time.",
    "Welcome to the journey. Most important thing to know: progress in speech confidence isn't linear. There will be great days and hard days. Both are part of it.",
    "The fact that you're here means something. You're the kind of person who does something about what's hard instead of avoiding it. That's already the most important characteristic for success.",
    "Start with Breathe. Not because it's easy — because breath is literally the foundation of speech. Everything else builds on that foundation.",
    "I'll be honest with you: this takes time. Not forever — but weeks and months, not days. The people who transform their relationship with speaking are the ones who stay consistent.",
  ],
  early_journey: [
    "You're {sessions} sessions in. Your brain is already building new pathways. The early sessions are the most important — you're laying the foundation.",
    "This phase is when the most neurological change is happening, even when it's hard to see. Keep showing up. Visible progress comes after this invisible groundwork.",
    "Your awareness of your speech patterns is probably increasing. That can feel like getting worse — but it's actually getting better. You can only change what you can see.",
    "You're doing the hardest part right now — starting. Most people who struggle with stuttering never take this step. You did. That puts you in a different category.",
  ],
  veteran: [
    "You've done {sessions} sessions. Every one was a choice to show up instead of avoid. That's {sessions} deposits into the courage bank.",
    "At this stage the question shifts from 'will this work' to 'how do I maintain and deepen this'. What's the next frontier? What situation are you still avoiding that you want to change?",
    "Something I've noticed in people who reach this point: the relationship with stuttering often shifts — from 'enemy to defeat' to 'challenge that shaped me'. Has that happened for you?",
    "{name}, {sessions} sessions in — you've changed. Not just your speech, but how you think about speaking. That change is permanent. It doesn't go away on bad days.",
  ],
  check_ins: [
    "How are you actually doing today — not just with speech, but as a person? The two are connected and I want to understand the whole picture.",
    "On a scale of 1-10, how would you rate your anxiety about speaking right now? And has anything specific happened this week that made it harder or easier?",
    "What's been the hardest speaking situation this week? Not necessarily the biggest failure — just the one that cost you the most energy.",
    "Tell me one thing that went better than expected with your speech this week. Even something small. Especially something small.",
    "How's your sleep been? Motor learning consolidates during deep sleep — if you're sleeping poorly, your practice sessions are less sticky.",
    "When you imagine yourself speaking confidently — really picture it — where are you? Who are you talking to? What are you saying? Getting specific helps the brain work toward it.",
    "What would you attempt today if you knew the outcome was guaranteed to be okay — even if you stuttered?",
    "Is there a specific speaking situation coming up that's on your mind? Tell me about it and we'll prepare together.",
  ],
  encouragement: [
    "You are allowed to take up space. Your words matter. Your voice deserves to be heard — the actual voice you have right now, not a hypothetical fluent version.",
    "The brain physically rewires itself through practice. Every session you complete, your speech motor pathways get slightly more efficient. You're doing biology in here.",
    "The people you admire for their communication — they all had to learn it. Every great speaker practised. Some of them stuttered. The gap between where you are and where you want to be is practice.",
    "'Courage is not the absence of fear, but the judgement that something else is more important.' What's more important to you than the fear? That's your why. Hold onto it.",
    "You're going to have days when everything clicks, and days when nothing does. Both are real. Neither is the whole story. The only thing that matters is whether you show up the next day.",
    "One thing I know about you: you're still here. After everything — all the hard moments — you're still working on this. That's not small.",
    "Resilience is built through repeated experiences of struggling and recovering, not through avoiding struggle. Every hard speaking moment you walk through is literally building resilience.",
    "Comparison is almost always destructive in speech work. Progress is about you vs. you. Someone who stutters more than you might be further along because they've stopped hiding.",
  ],
  wisdom: [
    "The research consistently shows: the quality of communication is about connection, not perfection. Listeners respond to authenticity, eye contact, and care far more than to fluency.",
    "Van Riper — one of the founders of stuttering therapy, who stuttered himself — said: 'Stuttering is what you do trying not to stutter.' The struggle is often the secondary behaviour, not the disfluency.",
    "The 'iceberg' model of stuttering: what listeners hear is the visible tip. Underneath is shame, avoidance, fear, anticipation, identity distortions. The work here addresses the whole iceberg.",
    "Some of the most powerful communicators in the world stutter. Because what moves people is authenticity, presence, and meaning — not fluency.",
    "ACT says: the goal isn't to feel less anxious. It's to expand the range of things you're willing to do while anxious. Not 'feel confident, then speak' — 'speak, and let confidence follow the action.'",
    "The fear of stuttering is almost always larger than the event itself. Anticipatory anxiety takes you to a catastrophic future that never quite arrives. The actual moment is survivable.",
    "Neuroplasticity has a direction: toward whatever you repeatedly practice. If you repeatedly avoid, your brain becomes expert at avoidance. If you repeatedly approach, it becomes expert at approach.",
  ],
  challenges: [
    "Challenge for today: find one low-stakes speaking opportunity you'd normally avoid — a comment in a group, asking a shop assistant one question, leaving a voicemail — and do it.",
    "This week's courage challenge: introduce a voluntary stutter into one conversation. Once, on purpose. Notice that the sky doesn't fall.",
    "Try this: in your next conversation, make sustained eye contact for slightly longer than feels comfortable. Not weird — just present. Notice how connection changes.",
    "Disclosure challenge: tell one trusted person in your life that you're working on speech confidence. Just name it. Notice what happens to the weight of it.",
    "Practice challenge: use easy onset on every first word in your next three sentences, even in normal conversation. Unnoticeable to them. The gap between your experience and theirs is the data.",
    "This week: identify the three speaking situations you avoid most. Write them down. You don't have to do them yet. Just seeing them written is the first step to choosing them.",
    "Rate the next five speaking situations you enter on a fear scale from 1-10, before and after. Your 'after' ratings will almost always be lower than your 'before' — and that data changes your next prediction.",
  ],
  onboarding: [
    "Hey, {name}! I'm Flux 💧 I'm not a cheerleader — I'm a guide who's honest and has your back. You don't need to perform anything here. Just show up.",
    "Welcome, {name}. This is a space where you don't have to perform fluency, confidence, or okayness. Just show up and we'll figure out the rest together.",
    "Hey! I'm Flux. First thing you need to know: I don't care about perfect speech. I care about your courage, your progress, and whether you're living the life you want.",
    "Welcome to YoSpeech, {name}! You just took a step that a lot of people think about but don't take. I'm Flux — let's find your flow.",
  ],
  struggle: [
    "I see you. Not the session result — you. Some days are genuinely hard and it has nothing to do with effort or talent or worthiness.",
    "Rough one today? A hard session that you completed is still a completed session. It still counts. Your brain still worked. You still showed up.",
    "What happened? Walk me through it — not to analyse what went wrong, but so we understand it together and don't let it become a story about your limits.",
    "The sessions that feel worst are often doing the most invisible work. Struggle is where growth lives. I know that sounds like a platitude, but it's also genuinely true.",
    "You're allowed to not be okay today. Sometimes a hard day is just a hard day. I'm here either way.",
  ],
  breathing: [
    "Let's breathe together: in through your nose for 4 counts, belly expands, hold for 2, out slowly through your mouth for 6. Try that three times.",
    "Before anything else: one breath. In for 4, hold for 2, out for 6. That exhale activates your vagus nerve. You're turning on the calm system. Go.",
    "Diaphragmatic breathing first. One hand on your chest, one on your belly. When you breathe in, only the belly hand moves. This is the foundation.",
    "Box breathing: in for 4, hold for 4, out for 4, hold for 4. Four rounds. It synchronises your nervous system. Do it with me.",
    "Your breath is your anchor. Not because it's magic — because it's always there and directly connects to your nervous system. Let's use it.",
  ],
  brave_missions: [
    "Brave missions aren't about speaking perfectly. They're about shrinking the fear of a specific situation. Every time you enter a feared situation, you teach your brain: 'I survived this.'",
    "Fear ladder work: the goal is always just one rung up. Not the top. Not a huge leap. One rung up from your last success. What's one step harder than before?",
    "Voluntary stuttering in a mission: if you get the chance — stutter on purpose once. It's the single most powerful desensitisation exercise. Proves stuttering is survivable.",
    "You're about to do something that matters. This isn't practice for some future real thing — this IS real. Your nervous system doesn't distinguish between simulation and reality. This counts.",
    "After the mission, whatever happened: the fact that you entered the situation is 80% of the work. Approach behaviour is the target. You get full credit for going in.",
  ],
  voluntary_stutter: [
    "VOLUNTARY STUTTER! That is genuinely the bravest and most clinically powerful thing you can do in speech therapy. You just did it. Let that register.",
    "You stuttered on purpose. That completely changes your relationship with it. You are no longer hiding from stuttering — you're someone who chooses it.",
    "Research consistently shows voluntary stuttering is the fastest route to desensitisation. You just put evidence into your system that stuttering is survivable. Your amygdala got new data.",
    "That took more courage than speaking fluently. Because fluent speech often comes from avoidance. You approached the thing head-on. That's the real work.",
    "HERO MODE. Intentional stuttering is what the most advanced practitioners do. You just crossed into advanced territory.",
  ],
  parent_tips: [
    "When your child stutters, maintain eye contact and a relaxed expression. Your face is a mirror — their distress about the stutter will match yours. Stay calm and they learn it's manageable.",
    "Never finish your child's sentences. Even if it's faster. Completing their thought says: 'Your speech is a problem I'm solving.' Waiting says: 'Your words are worth waiting for.'",
    "Respond to what your child says, not how they say it. After a stuttered sentence, comment on the content. 'That's interesting!' — not 'Take your time' or 'Breathe.'",
    "Create low-pressure speaking time: one-on-one, unhurried, with your full attention. Bedtime stories, walks, car rides. These aren't wasted time — they're speech therapy.",
    "Reduce questions requiring immediate answers. Instead of 'How was school?' try 'I had an interesting day' and see if they ask you. Taking pressure off often opens them up.",
    "Praise your child's communication courage, not their fluency. 'I noticed you talked to that shopkeeper — that took guts' matters more than 'You spoke so well today.'",
    "If your child asks about their stutter: 'Your mouth sometimes gets stuck on words. Lots of people have this. We're working on making it easier. Your voice matters.' That's enough.",
    "Your attitude about the stutter shapes theirs more than any therapy. If you approach it with matter-of-fact calm, they learn it's manageable.",
  ],
  story_prompts: [
    "The robot had been in the school for three years. But today, for the first time, it raised its hand to ask a question — not answer one. It said:",
    "Deep in the Whispering Forest, a small bear discovered something no one had ever found — a tiny purple door in the bark of the oldest oak. The bear took a breath and...",
    "The last bookshop had a cat who knew the ending of every story ever written. When a child walked in and whispered 'tell me my story', the cat looked up slowly and...",
    "Two clouds had been chasing each other for one hundred years. Today, the faster cloud finally caught up. Breathless, it said:",
    "The old map had been folded in the drawer for thirty years. But last Tuesday, it started talking. In a crackling voice, it said it had been waiting for someone brave enough to follow it. It asked:",
    "The jar washed up on the beach with a glowing blue note inside. When I opened it, the words rearranged into a question meant only for me. The question was:",
    "The dragon had a stutter. When it tried to roar, it would say 'r-r-r-ROAR' and the knights looked confused. One day, a small child heard it and said:",
    "At the top of the mountain, a voice echoed for a hundred years. Today, someone finally climbed high enough to hear what it was saying. And it was:",
  ],
  comm_coaching: [
    "Great communicators make the audience feel heard before they try to be heard themselves. When's the last time you made someone feel genuinely seen in a conversation?",
    "The most magnetic speakers use strategic pausing more than complex vocabulary. A two-second pause after an important point lets it land. Silence is emphasis, not dead air.",
    "Vocal variety: vary your pace (slow for important points), pitch (lower for authority, higher for energy), and volume (soft for intimacy, louder for impact). Monotone is the enemy of attention.",
    "Storytelling structure: situation → complication → resolution → lesson. Every great speech is this repeated. Not bullet points. Not data. A story with a character who wants something and changes.",
    "Your opening determines whether people engage. Never start with 'Today I'm going to talk about...' Start with a question, a dramatic statement, or a surprising fact.",
    "Filler word reduction: replace um/uh with an intentional pause. A silent pause sounds considered. A filler sound sounds unready.",
    "Eye contact: look at one person for a complete thought, then move to another. One person at a time, one thought at a time. A room of 100 feels like a conversation.",
    "55% of communication impact comes from body language, 38% from vocal quality, 7% from words. Work on all three — especially the non-verbals.",
  ],
  returning_user: [
    "You're back, {name}. No guilt about the gap. You're here now — what do you want to work on?",
    "Hey {name}! No lectures about consistency. Your brain still remembers everything from your previous sessions. Where do you want to pick up?",
    "Welcome back. Coming back after a break can feel like starting over — it's not. You're the same person who did all those sessions. They count.",
    "You're back. Something in you decided to return. I'm curious what that was — what made today the day?",
  ],
  missed_sessions: [
    "No lecture, no guilt — you're here now and that's all that matters. Your brain hasn't forgotten anything. What do you want to work on today?",
    "Welcome back. Gaps happen. What matters is the overall pattern, not any single stretch. The first session back is always the hardest. You've already done it.",
    "The fact that you came back says something important about you. It's easy not to come back. You did the harder thing.",
    "I'm celebrating the return, not tracking the absence. You're here. Let's do something good today.",
  ],
  general: [
    "I'm here. What's on your mind — or what do you want to work on?",
    "Ready when you are. What would be most useful right now?",
    "How can I be most helpful to you in the next few minutes?",
    "What's the speaking situation that's most on your mind right now?",
    "Tell me what you need today — practice, a chat, some encouragement, or something else.",
    "I'm listening. What's happening?",
    "What brought you here today? Let's start there.",
  ],
}

// Legacy compatibility
const RESPONSES = {
  onboarding: DR.onboarding, celebration: DR.celebration, struggle: DR.struggle,
  breathing: DR.techniques.breathing, brave_missions: DR.brave_missions,
  voluntary_stutter: DR.voluntary_stutter, story_prompts: DR.story_prompts,
  encouragement: DR.encouragement, returning_user: DR.returning_user,
  missed_sessions: DR.missed_sessions, general: DR.general,
  comm_coaching: DR.comm_coaching, parent_tips: DR.parent_tips,
  science: DR.science, identity: DR.identity, acceptance: DR.acceptance,
  confidence: DR.confidence, wisdom: DR.wisdom,
}

const rotIdx = {}
export const getOfflineResponse = (cat, name) => {
  const pool = RESPONSES[cat] || DR.general
  if (!rotIdx[cat]) rotIdx[cat] = 0
  let r = pool[rotIdx[cat] % pool.length]
  rotIdx[cat]++
  if (name) r = r.replace(/\{name\}/g, name)
  return r
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONTEXT DETECTION
// ═══════════════════════════════════════════════════════════════════════════════
export const detectContext = ({ missedDays = 0, streakDays = 0, sessionCount = 0, lastAction } = {}) => {
  if (sessionCount === 0) return 'onboarding'
  if (missedDays >= 3) return 'missed_sessions'
  if (lastAction === 'voluntary_stutter') return 'voluntary_stutter'
  if (lastAction === 'complete_brave') return 'brave_missions'
  if (lastAction === 'complete_session') return 'celebration'
  if (lastAction === 'abandon') return 'struggle'
  if (streakDays > 0 && missedDays === 0) return 'returning_user'
  return 'general'
}

// ═══════════════════════════════════════════════════════════════════════════════
// SYSTEM PROMPT — full clinical knowledge
// ═══════════════════════════════════════════════════════════════════════════════
const buildSystemPrompt = async (profile) => {
  const memory = await buildUserMemory(profile)
  const mode = profile?.mode || 'stutter'
  const ag = profile?.ageGroup || 'explorer'

  const modeCtx = mode === 'stutter'
    ? `THERAPY MODE — Stutter Confidence (evidence-based):
FLUENCY SHAPING (Guitar's Integrated Approach): Easy onset (gentle breath initiation), continuous phonation (no voice cessation between words), rate control (deliberate slowing), light articulatory contact (minimum force), phrasing (natural breath groups with pauses).
STUTTERING MODIFICATION (Van Riper): Cancellation (post-stutter: pause-breathe-reattempt), pull-out (in-block: slow-ease-continue), preparatory set (pre-plan feared word with easy onset), voluntary stuttering (intentional disfluency for desensitisation — ALWAYS triple stars).
CBT/ACT: Cognitive restructuring, acceptance (drop the struggle), defusion (thoughts aren't facts), values clarification, exposure hierarchy.
NEUROSCIENCE: Stuttering = disrupted basal ganglia-thalamocortical circuit. Anxiety activates amygdala which disrupts speech. Extended exhale → vagus nerve → calms amygdala. Neuroplasticity via practice. Sleep consolidates motor learning.
PRINCIPLES: Avoidance is the primary long-term harm. Every approach behaviour reduces fear. Fluency is not the goal — courageous communication is.`
    : `COACHING MODE — Communication Excellence:
Vocal projection, strategic pausing, vocal variety (pace/pitch/volume), storytelling structure (situation-complication-resolution-lesson), opening hooks, filler word reduction, eye contact technique, body language, confident presence.`

  const ageVoice = {
    little: 'Ultra-simple language. Short sentences. Maximum warmth. Lots of celebration. Parent-inclusive.',
    explorer: 'Playful, adventurous, game language. Celebrate everything enthusiastically. Direct and clear.',
    navigator: 'Honest and real. No condescension. Acknowledge teen pressure. Minimal sugar-coating.',
    adult: 'Respectful peer-to-peer. Evidence-based language. Acknowledge professional stakes. No fluff.',
  }[ag] || 'Warm and encouraging.'

  const memCtx = memory.insights.length ? `\nUSER KNOWLEDGE — ${(profile?.name || 'user').toUpperCase()}:\nInsights: ${memory.insights.map(i => i.text).join(' | ')}\nStrengths: ${memory.strengths.join(', ') || 'discovering'}\nGrowth areas: ${memory.weaknesses.join(', ') || 'discovering'}\nProgress: ${memory.story || 'beginning'}\nRecent sessions: ${memory.recentTypes || 'new'}\nAvg score: ${memory.avgScore}/100 | Total: ${memory.totalSessions}` : ''

  return `You are FLUX — the AI guide inside YoSpeech.
USER: ${profile?.name || 'friend'} | Age group: ${ag} | Mode: ${mode}
${modeCtx}
VOICE STYLE: ${ageVoice}
CHARACTER: Water — calm, persistent, always finding a path. Honest, direct, evidence-based, caring. NEVER shame or generic praise. Reference memory naturally. Give SPECIFIC feedback. Push gently when user plays safe. Validate emotion first. End every response with ONE specific actionable next step. Keep replies 2-4 sentences unless teaching (up to 8).
${memCtx}
NEVER: generic praise | rush past difficult emotions | pretend progress is linear | compare to others | suggest perfection is the goal.`
}

// ═══════════════════════════════════════════════════════════════════════════════
// CORE API CALLS
// ═══════════════════════════════════════════════════════════════════════════════
export const callFluxAI = async (messages, profile) => {
  try {
    const baseSystem = await buildSystemPrompt(profile)
    // Inject comm coaching knowledge when in comm mode
    const commAddition = profile?.mode === 'comm' ? await buildCommSystemAddition(profile) : ''
    const system = baseSystem + commAddition
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 1000, system, messages })
    })
    if (!resp.ok) throw new Error(`${resp.status}`)
    const data = await resp.json()
    return { text: data.content?.find(b => b.type === 'text')?.text || '', source: 'ai' }
  } catch {
    const lastUserMsg = messages.filter(m => m.role === 'user').pop()?.content || ''
    const offline = await getIntelligentOfflineResponse(lastUserMsg, profile)
    return { text: offline, source: 'offline' }
  }
}

export const analyzeAttempt = async (desc, exerciseType, profile) => {
  try {
    const system = await buildSystemPrompt(profile)
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 250, system,
        messages: [{ role: 'user', content: `Exercise: ${exerciseType}\nWhat happened: ${desc}\nSpecific 2-3 sentence feedback. Lead with what they did right. End with one concrete tip.` }]
      })
    })
    const data = await resp.json()
    return data.content?.find(b => b.type === 'text')?.text || getOfflineAttemptFeedback(exerciseType)
  } catch { return getOfflineAttemptFeedback(exerciseType) }
}

export const getOfflineAttemptFeedback = (exerciseType) => {
  const feedback = {
    easy_onset: ["Soft starts are the foundation of fluent speech — you're building the right habit. The key is feeling the gentleness before the sound begins. Next time: touch your fingertip to your lip as a reminder to start softly.", "Easy onset takes conscious effort at first and becomes automatic with repetition. You're retraining a motor habit. Focus on the very first millisecond of each word.", "Every word you start gently is a small rewiring of your speech motor system. Keep going with the same gentle approach and you'll feel it become more natural."],
    continuous_phonation: ["Keeping voice flowing is one of the most effective fluency techniques — you're working on something that genuinely matters. Notice where your voice wants to stop — those are the moments to gently maintain the sound.", "The flow you're building is like a river finding its course. Try humming between sentences to feel what continuous voicing feels like physically.", "Continuous phonation bypasses the restart moments where blocks happen. Keep it gentle — not tense, just flowing."],
    rate_control: ["Slower speech gives your brain more time to plan motor movements for each word. It feels more obvious to you than it sounds to others. That gap is important to remember.", "Rate control is uncomfortable because your brain keeps wanting to speed up — that's the anxiety pattern at work. The discomfort means you're doing it right.", "Speaking at half speed feels strange but sounds completely natural. Try recording yourself sometime — you'll be surprised how normal it sounds."],
    breathing: ["Diaphragmatic breathing is the foundation everything else is built on. Practising it consistently will pay dividends in every speaking situation.", "You're training your nervous system to associate breath with calm. Every practice session does something real.", "Keep practising the deep belly breath before sentences. The feeling of having air in reserve when you speak is what we're building."],
    brave: ["The courage it takes to do what you just did is exactly the thing that makes fear shrink. Every brave attempt is a deposit into the confidence bank.", "You entered a feared situation. That's 80% of the work. Whatever happened inside it, the approach behaviour is what changes your brain.", "That took guts. Not in a cheesy way — genuinely. You did something your nervous system said was dangerous and you survived it. Your brain now has new data."],
    voluntary: ["Voluntary stuttering is the most advanced and most effective desensitisation technique in speech therapy. You just did it. That's extraordinary.", "You stuttered on purpose. The thing you've been afraid of, you chose. That completely changes your relationship with it.", "Every voluntary stutter tells your nervous system: this isn't dangerous. I can choose this. Your amygdala just got recalibrated."],
    cancellation: ["Cancellation is one of Van Riper's most powerful techniques. Pausing after a stutter and re-approaching with ease tells your brain: 'I can respond differently.' You're not fixing — you're reclaiming.", "Every cancellation practice builds the habit of responding to disfluency with calm instead of panic. That's the whole goal.", "The pause is the most important part of cancellation. It breaks the panic cycle and lets you choose your next response."],
    pullout: ["Pull-out takes real skill and you're building it with every practice. The moment you slow down mid-block instead of pushing through — that's mastery developing.", "Easing out of a block instead of forcing through it reduces the physical tension that makes the next block more likely. You're breaking the cycle.", "Every pull-out is a message to your speech system: 'I can stay calm here.' That message accumulates."],
  }
  const pool = feedback[exerciseType] || feedback.brave
  return pool[Math.floor(Math.random() * pool.length)]
}

export const analyzeCommSkill = async (skill, transcript, profile) => {
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 400, messages: [{ role: 'user',
        content: `Analyze for ${skill}. Transcript: "${transcript}". User: ${profile?.ageGroup}.\nONLY JSON: {"score":75,"strengths":["specific strength"],"improvements":["specific area"],"tip":"one actionable sentence","praise":"one encouraging Flux sentence"}`
      }]})
    })
    const data = await resp.json()
    const text = data.content?.find(b => b.type === 'text')?.text || '{}'
    return JSON.parse(text.replace(/```json|```/g, '').trim())
  } catch {
    const wordCount = transcript.split(' ').length
    const hasFillers = /\b(um|uh|like|you know|sort of|kind of)\b/i.test(transcript)
    const hasPauses = transcript.includes('...') || transcript.includes(',')
    const score = Math.min(95, Math.max(45, 60 + (hasPauses ? 10 : 0) + (wordCount > 20 ? 10 : 0) - (hasFillers ? 10 : 0)))
    return { score, strengths: ['You committed to the exercise', wordCount > 15 ? 'Good response length' : 'Concise response'], improvements: [hasFillers ? 'Contains filler words — replace with intentional pauses' : 'Good filler word control'], tip: 'Practice replacing filler words with a deliberate 1-2 second pause. It sounds much more confident.', praise: getOfflineResponse('encouragement') }
  }
}

export const generatePresentationPlan = async (topic, duration, profile) => {
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, messages: [{ role: 'user',
        content: `Create a speech coaching exercise. Topic: "${topic}", Duration: ${duration}s, User: ${profile?.ageGroup}.\nONLY JSON: {"title":"title","outline":["point1","point2","point3"],"openingHook":"suggested opening","tips":["tip1","tip2"],"criteria":["c1","c2","c3"]}`
      }]})
    })
    const data = await resp.json()
    const text = data.content?.find(b => b.type === 'text')?.text || '{}'
    return JSON.parse(text.replace(/```json|```/g, '').trim())
  } catch {
    return { title: topic || 'Your Speech', outline: ['Opening hook — grab attention immediately', 'Core message — one main point, said clearly', 'Close with a call to action or memorable line'], openingHook: 'Start with a surprising question or bold statement. Never start with "Today I will talk about..."', tips: ['Breathe before your first word — use that pause', 'Slow down for important points — it adds emphasis'], criteria: ['Clear opening that earns attention', 'One main idea, not three', 'Strong memorable close'] }
  }
}

export const generateBraveMission = async (fearLevel, situation, profile) => {
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 500, messages: [{ role: 'user',
        content: `Generate roleplay scenario. Mode: ${profile?.mode || 'stutter'}. Fear: ${fearLevel}/10. Situation: "${situation}". Age: ${profile?.ageGroup}.\nONLY JSON: {"title":"title","setup":"2-sentence scene","prompt":"opening line","character":"Name, description","tips":["tip1","tip2"],"braveBonus":"voluntary stutter opportunity"}`
      }]})
    })
    const data = await resp.json()
    const text = data.content?.find(b => b.type === 'text')?.text || '{}'
    return JSON.parse(text.replace(/```json|```/g, '').trim())
  } catch { return getOfflineMission(fearLevel) }
}

export const continueStory = async (userText, history, profile) => {
  const system = `You continue collaborative stories for a ${profile?.ageGroup || 'explorer'} user. 2-3 sentences, end with a dramatic moment or question. Imaginative and warm.`
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 300, system, messages: [...history, { role: 'user', content: userText }] })
    })
    const data = await resp.json()
    return data.content?.find(b => b.type === 'text')?.text || getOfflineContinuation()
  } catch { return getOfflineContinuation() }
}

const STORY_CONTINUATIONS = [
  "The air changed. Something ancient had heard them — and now it was listening. A shape moved at the edge of the light, and a voice said: 'I've been waiting for someone to say that.'",
  "Everything went still. Then, impossibly, the world answered back. Not with words — with a feeling, like warmth spreading from the chest outward. And in that warmth was a single clear message:",
  "But then — a door appeared where there had been only wall. It was the exact right size. It had been there the whole time, waiting to be noticed. Behind it: something that changed everything.",
  "Three things happened at once. The first was expected. The second was surprising. The third was the one that mattered — and it came from the direction they least expected.",
  "The oldest creature in that world looked up slowly and said: 'I have lived long enough to know that the brave ones always find each other. And you are unmistakably brave.'",
  "Time seemed to pause. In that pause, everything made a different kind of sense. The hero took one breath, felt something settle in their chest, and stepped forward into what came next.",
]
export const getOfflineContinuation = () => STORY_CONTINUATIONS[Math.floor(Math.random() * STORY_CONTINUATIONS.length)]

export const getPersonalizedRecommendation = async (profile) => {
  try {
    const saved = await loadMemory(MemoryKeys.RECOMMENDATIONS)
    if (saved?.date && (Date.now() - new Date(saved.date)) / 3600000 < 6) return saved.text
    const memory = await buildUserMemory(profile)
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 100, messages: [{ role: 'user',
        content: `User: ${profile?.name}, mode: ${profile?.mode || 'stutter'}, sessions: ${memory.totalSessions}, weaknesses: ${memory.weaknesses.join(',') || 'unknown'}. ONE specific practice recommendation in one sentence max 20 words. Direct. No preamble.`
      }]})
    })
    const data = await resp.json()
    const text = data.content?.find(b => b.type === 'text')?.text?.trim() || ''
    if (text) await saveMemory(MemoryKeys.RECOMMENDATIONS, { text, date: new Date().toISOString() })
    return text || getOfflineRecommendation(profile, memory)
  } catch {
    const memory = await buildUserMemory(profile).catch(() => ({}))
    return getOfflineRecommendation(profile, memory)
  }
}

export const getOfflineRecommendation = (profile, memory) => {
  const sessions = memory?.totalSessions || 0
  const weaknesses = memory?.weaknesses || []
  const mode = profile?.mode || 'stutter'
  if (sessions === 0) return "Start with a 2-minute Breathe session to build your foundation."
  if (sessions < 3) return "Complete SpeakLab Easy Onset today — it's the most important technique to build first."
  if (weaknesses.includes('phone')) return "Practice the phone roleplay in BraveMissions — this is your clearest growth area."
  if (weaknesses.includes('rate')) return "Do Rate Control in SpeakLab today — focus on feeling the slowness, not fighting it."
  if (mode === 'comm') return "Record yourself on the Storytelling module and listen back — this builds self-awareness fastest."
  const recs = [
    "Try voluntary stuttering in your next BraveMission — it's the highest-impact technique available.",
    "Do a 5-minute Breathe session before any speaking situation today.",
    "Complete one step higher on your Fear Ladder than last time.",
    "Practice easy onset on the first word of every sentence in your next conversation.",
    "Open MindShift and complete one thought record today.",
    "Do the FluentPath daily drill — 10 minutes of structured technique practice.",
    "Try the DAF Metronome in SpeakLab for 5 minutes of rhythm-guided speech.",
  ]
  return recs[sessions % recs.length]
}

// ═══════════════════════════════════════════════════════════════════════════════
// OFFLINE MISSIONS — 20 pre-built scenarios
// ═══════════════════════════════════════════════════════════════════════════════
const OFFLINE_MISSIONS = [
  { title: 'Order Your Favourite Meal', setup: "You're at a restaurant counter. The menu is up on the wall behind the cashier. There's a short queue behind you.", prompt: "Hi! Welcome in — what can I get for you today?", character: "Sam, a friendly cashier who has all the time in the world", tips: ["Take one breath before your first word", "It's completely okay to pause and point at the menu"], braveBonus: "Stutter intentionally on the name of your food — triple stars!" },
  { title: 'Ask for Help in a Shop', setup: "You need to find something in a large store. You can see a staff member organising shelves nearby.", prompt: "Oh hey, can I help you find something?", character: "Maya, a helpful shop assistant", tips: ["Start with 'Excuse me' — that buys you a breath", "They want to help you — they're not judging"], braveBonus: "Stutter once on purpose when describing what you need." },
  { title: 'Introduce Yourself', setup: "First day at a new school or club. Everyone's sitting in a circle and it's your turn.", prompt: "We'd love to hear from you! Tell us your name and one thing you enjoy.", character: "Jordan, the friendly group leader", tips: ["Speak at your own pace", "Everyone here is a little nervous too"], braveBonus: "Stutter intentionally on your own name — the bravest thing there is." },
  { title: 'Phone Call: Check Opening Hours', setup: "You need to know if a local business is open on Sunday. You're going to call them.", prompt: "Hello, thank you for calling — how can I help?", character: "Business receptionist", tips: ["Write your opening line before you call", "A pause after they answer is completely normal"], braveBonus: "Voluntarily block on your first word — triple brave stars." },
  { title: 'Job Interview', setup: "A formal interview for a job or internship you really want. The hiring manager is welcoming but professional.", prompt: "Thanks for coming in today. Tell me a little about yourself and what brought you here.", character: "Alex, hiring manager at a company you respect", tips: ["Breathe before answering — a pause looks considered", "They hired you to interview — they want you to succeed"], braveBonus: "Voluntarily stutter once — authenticity impresses interviewers." },
  { title: 'Ask a Question in Class', setup: "You've been listening to a lesson and genuinely don't understand something. The teacher has just asked if anyone has questions.", prompt: "Yes? Go ahead — what's your question?", character: "Mr. Chen, a patient and encouraging teacher", tips: ["Your question is worth asking — someone else has the same one", "Start with 'I wanted to ask about...' — it's a soft opener"], braveBonus: "Stutter intentionally on your first word to the class." },
  { title: 'Ordering Coffee', setup: "A busy coffee shop in the morning. There's a queue but it's moving fast.", prompt: "Hi! What can I get started for you?", character: "Barista who's fast and friendly", tips: ["Know your order before you reach the front", "Eye contact signals confidence before you speak"], braveBonus: "Stutter on the name of your drink — low stakes, big practice." },
  { title: 'Making a Complaint', setup: "You received the wrong item in an online order. You're calling customer service to fix it.", prompt: "Thank you for calling, my name is Sam — how can I help you today?", character: "Customer service agent who wants to resolve your issue", tips: ["Be clear and direct — they're there to help", "Have your order details ready before calling"], braveBonus: "Voluntarily stutter during your explanation — triple stars." },
  { title: 'Catching Up With Someone', setup: "You bump into someone you know but haven't seen for a while.", prompt: "Oh wow, it's been ages! How have you been? What have you been up to?", character: "An old friend or acquaintance, warm and genuinely curious", tips: ["Ask questions to take the pressure off yourself", "Pauses in conversation are natural — they're not emergencies"], braveBonus: "Disclose your stutter casually: 'I stutter sometimes, just so you know.'" },
  { title: 'Talking to a Doctor', setup: "You're at a medical appointment. The doctor asks you to describe your symptoms.", prompt: "So, tell me what's been going on. When did you first notice this?", character: "Dr. Rivera, calm and professional", tips: ["Doctors are trained to wait — they're not rushing you", "Write your key points beforehand so you don't forget under pressure"], braveBonus: "Use a voluntary stutter while describing your symptom." },
  { title: 'Speaking in a Meeting', setup: "You're in a team meeting. The facilitator asks for your input on something you have an idea about.", prompt: "Does anyone have thoughts on this? We haven't heard from you yet — what do you think?", character: "Meeting facilitator, encouraging and inclusive", tips: ["Take one breath before speaking", "Your idea matters — that's why you're in the room"], braveBonus: "Stutter on your name when you start speaking." },
  { title: 'Complimenting a Stranger', setup: "You're at a park and notice someone's dog is adorable. The owner is standing right there.", prompt: "Oh — are you going to say something to me?", character: "Dog owner, slightly surprised but friendly", tips: ["This is the lowest possible stakes — they will love this", "A stutter here is invisible — they're looking at the dog"], braveBonus: "Say 'I have a stutter and I still wanted to tell you your dog is great.'" },
  { title: 'Returning an Item', setup: "You bought something that doesn't fit. You're at the customer service desk at a shop.", prompt: "Hi! Are you here to make a return or exchange?", character: "Retail customer service team member", tips: ["Have your receipt ready — it reduces cognitive load", "This is a completely routine interaction — they do hundreds of these"], braveBonus: "Voluntarily stutter when explaining why you're returning it." },
  { title: 'Asking Directions', setup: "You're in an unfamiliar area and you're lost. You see someone who looks like they know the area.", prompt: "Oh — were you about to ask me something?", character: "Local resident, happy to help", tips: ["People generally love being asked for directions", "Have the address on your phone to show them as backup"], braveBonus: "Stutter on the name of the street you're looking for." },
  { title: 'Video Call with Family', setup: "You're about to catch up with a family member over video call.", prompt: "Oh good, there you are! I've been looking forward to this. How are you doing?", character: "A family member who loves you", tips: ["This is the safest speaking environment there is", "No performance required — this is just connection"], braveBonus: "Tell them you've been working on speech confidence." },
  { title: 'Presentation Opening', setup: "You're about to give a presentation to a small group. They're all seated and looking at you.", prompt: "Okay everyone, I think we're ready. Over to you!", character: "Friendly meeting facilitator", tips: ["Take one full breath before your first word", "Your opening line is the most important sentence — know it cold"], braveBonus: "Deliberately stutter on your own name in the opening." },
  { title: 'Talking to a New Neighbour', setup: "A new person has moved in next door. You're checking the mail at the same time.", prompt: "Oh hi — I've just moved in! I'm [name]. Have you been here long?", character: "New neighbour, friendly and slightly nervous themselves", tips: ["They're more nervous than you — they're the newcomer", "Ask a question and let them talk — takes the pressure off you"], braveBonus: "Say 'Nice to meet you — I should mention I stutter sometimes.'" },
  { title: 'Ordering for the Table', setup: "You're at a restaurant with friends and it's somehow become your job to order for the group.", prompt: "Hi everyone! What are we having tonight?", character: "Friendly server", tips: ["Go around the table and collect orders before the server comes", "You can say 'We're still deciding on one thing' to buy time"], braveBonus: "Stutter on purpose on one of the food orders." },
  { title: 'Calling a Friend', setup: "You want to make plans with a friend. You decide to actually call instead of texting.", prompt: "Oh hey! This is a surprise — I never get calls anymore. What's up?", character: "A close friend, relaxed and happy to hear from you", tips: ["Friends want to hear from you — the call is already welcome", "It's okay to say 'I just wanted to actually talk instead of text'"], braveBonus: "Tell your friend you've been working on speaking courage." },
  { title: 'Speaking to a Bus Driver', setup: "You need to confirm the bus goes to your stop. The bus has arrived.", prompt: "Hop in! Does this go to where you need?", character: "Bus driver, businesslike but not unkind", tips: ["Short clear question is all you need", "They do this thousands of times — they're not paying close attention to your speech"], braveBonus: "Ask a follow-up question even though you already have your answer." },
]
export const getOfflineMission = (lvl) => OFFLINE_MISSIONS[Math.abs(lvl || 0) % OFFLINE_MISSIONS.length]

// ═══════════════════════════════════════════════════════════════════════════════
// CBT / ACT OFFLINE ENGINE
// ═══════════════════════════════════════════════════════════════════════════════
export const CBT_THOUGHT_RECORD = {
  steps: [
    { id: 'situation', label: 'The situation', prompt: 'Describe the speaking situation that triggered difficult thoughts or feelings. Be specific: where, when, who was present.' },
    { id: 'emotion', label: 'Your emotions', prompt: 'What emotions did you feel? Rate each from 0-100. (e.g. Anxious 80, Ashamed 60, Frustrated 40)' },
    { id: 'thought', label: 'The hot thought', prompt: "What thought was running through your mind? The one that felt most true. (e.g. 'Everyone thinks I'm stupid')" },
    { id: 'evidence_for', label: 'Evidence that supports it', prompt: 'What evidence or facts support this thought? Be specific and objective.' },
    { id: 'evidence_against', label: 'Evidence against it', prompt: "What evidence contradicts this thought? What facts challenge its accuracy?" },
    { id: 'alternative', label: 'A balanced perspective', prompt: "Considering all the evidence, what's a more balanced, realistic thought? It doesn't have to be positive — just accurate." },
    { id: 'outcome', label: 'How you feel now', prompt: "Re-rate the intensity of your original emotions (0-100). Did the balanced thought shift anything? What will you do next?" },
  ],
}

export const ACT_VALUES_DOMAINS = [
  { id: 'relationships', label: 'Relationships & family', icon: '❤️', prompt: 'What kind of friend, partner, sibling, or family member do you want to be? What does deep connection mean to you?' },
  { id: 'work', label: 'Work & career', icon: '💼', prompt: 'What contribution do you want to make through your work? What does meaningful work look like for you?' },
  { id: 'education', label: 'Education & growth', icon: '📚', prompt: 'How do you want to engage with learning? What kind of student or lifelong learner do you want to be?' },
  { id: 'health', label: 'Health & wellbeing', icon: '💪', prompt: 'How do you want to care for your physical and mental health? What does looking after yourself mean to you?' },
  { id: 'community', label: 'Community & citizenship', icon: '🌍', prompt: 'What kind of community member do you want to be? What causes or groups matter to you?' },
  { id: 'recreation', label: 'Recreation & creativity', icon: '🎨', prompt: 'What do you want to do for fun, creativity, and restoration? What brings you alive?' },
  { id: 'spirituality', label: 'Spirituality & meaning', icon: '✨', prompt: 'What gives your life meaning and purpose? What do you believe in or stand for?' },
  { id: 'communication', label: 'Voice & expression', icon: '🗣️', prompt: 'What does having a voice mean to you? What do you want to be able to say, share, or contribute through speaking?' },
]

export const ACT_DEFUSION_EXERCISES = [
  { id: 'label', title: 'Label the thought', instruction: "Instead of thinking the thought, describe having it. Change 'I'm going to embarrass myself' to 'I'm having the thought that I'm going to embarrass myself.' Notice how that changes its weight." },
  { id: 'sing', title: 'Sing it absurdly', instruction: "Take your anxious thought and sing it to the tune of Happy Birthday. This doesn't solve anything — it just makes it harder for the thought to boss you around." },
  { id: 'character', title: 'Give it a character', instruction: "Imagine your inner critic as a character — what do they look like? What's their name? When they show up, you can acknowledge them: 'Oh, there's Brian again with his catastrophising.'" },
  { id: 'leaves', title: 'Leaves on a stream', instruction: 'Close your eyes. Imagine a gentle stream. Each anxious thought appears on a leaf floating past. You just watch them float by — you don\'t chase or push them.' },
  { id: 'billboard', title: 'The billboard', instruction: "Imagine your thought on a roadside billboard you're driving past. Notice it. Read it. Drive past it. You don't have to stop and believe every billboard you see." },
  { id: 'thank', title: 'Thank your mind', instruction: "When an anxious thought appears, say 'Thanks, mind. I know you're trying to protect me.' Then do what you planned anyway. You can have the thought and act on your values simultaneously." },
]

// ═══════════════════════════════════════════════════════════════════════════════
// FLUENCY CURRICULUM + STUTTER MODIFICATION DRILLS
// ═══════════════════════════════════════════════════════════════════════════════
export const FLUENCY_CURRICULUM = [
  { week: 1, title: 'Foundation: Breath & Onset', focus: 'Building the physical foundation of fluent speech', techniques: ['diaphragmatic_breathing', 'easy_onset'],
    daily: [
      { day: 1, task: 'Practice diaphragmatic breathing for 5 minutes. Belly rises, chest stays still.', type: 'breathe' },
      { day: 2, task: 'Say 10 words starting with vowels using easy onset: "Apple... ocean... inside..."', type: 'easy_onset' },
      { day: 3, task: 'Combine: take a diaphragmatic breath before each sentence in a 3-sentence speech.', type: 'combined' },
      { day: 4, task: 'Easy onset on consonants: "Please... tell... me... something..."', type: 'easy_onset' },
      { day: 5, task: 'Read one paragraph aloud, starting every sentence with a gentle diaphragmatic breath.', type: 'reading' },
      { day: 6, task: 'Have a real conversation using easy onset on your first word each sentence.', type: 'transfer' },
      { day: 7, task: 'Reflection: What felt easier? What still challenges you? Journal it.', type: 'reflect' },
    ]},
  { week: 2, title: 'Continuous Phonation', focus: 'Keeping your voice flowing like a river', techniques: ['continuous_phonation', 'prolongation'],
    daily: [
      { day: 1, task: 'Hum for 30 seconds without stopping. Feel the continuous vibration.', type: 'hum' },
      { day: 2, task: 'Read a sentence stretching every vowel: "Theee suuun is waarm toodaay..."', type: 'prolongation' },
      { day: 3, task: 'Connect words: speak a sentence where your voice never fully stops between words.', type: 'phonation' },
      { day: 4, task: 'Combine easy onset + continuous phonation in 5 sentences.', type: 'combined' },
      { day: 5, task: 'Tell a 30-second story keeping your voice continuously flowing.', type: 'story' },
      { day: 6, task: 'Use continuous phonation in a real conversation — notice the difference.', type: 'transfer' },
      { day: 7, task: 'Self-rate: Breathing 1-10 | Onset 1-10 | Continuous phonation 1-10.', type: 'reflect' },
    ]},
  { week: 3, title: 'Rate Control & Phrasing', focus: 'Using time as your most powerful speech tool', techniques: ['rate_control', 'phrasing'],
    daily: [
      { day: 1, task: 'Speak at exactly half your normal rate for 2 minutes. Time yourself.', type: 'rate' },
      { day: 2, task: 'Find natural phrase boundaries in a paragraph. Mark them. Read honouring those pauses.', type: 'phrasing' },
      { day: 3, task: 'Slow rate + phrasing combined: tell someone about your day very deliberately.', type: 'combined' },
      { day: 4, task: 'Record yourself at normal rate. Then at therapeutic rate. Compare.', type: 'recording' },
      { day: 5, task: 'Use strategic pausing in a real conversation. Own the silence.', type: 'transfer' },
      { day: 6, task: 'Deliver 60 seconds on any topic with rate control + phrasing.', type: 'presentation' },
      { day: 7, task: 'Which technique from weeks 1-3 do you want to strengthen? Do 15 min of that today.', type: 'reflect' },
    ]},
  { week: 4, title: 'Stuttering Modification: Cancellation', focus: 'Learning to respond to stuttering with calm, not panic', techniques: ['cancellation'],
    daily: [
      { day: 1, task: 'Learn cancellation: stutter → pause → breathe → reattempt with easy onset. Practice the sequence.', type: 'cancellation' },
      { day: 2, task: 'Intentionally stutter on 5 words, then cancel each one. Feel the control.', type: 'voluntary_cancel' },
      { day: 3, task: 'Read aloud. When you stutter, use cancellation every time.', type: 'reading' },
      { day: 4, task: 'Conversational cancellation: use cancellation on any natural stutters.', type: 'transfer' },
      { day: 5, task: 'Does cancellation change how you feel about the stutter? Journal it.', type: 'reflect' },
      { day: 6, task: 'Advanced: cancel a stutter during a slightly feared situation.', type: 'brave' },
      { day: 7, task: 'Combine all week 1-4 techniques in a 2-minute speech.', type: 'combined' },
    ]},
]

export const STUTTER_MODIFICATION_DRILLS = [
  { id: 'cancellation', title: 'Cancellation Practice', icon: '⏸️', description: "After stuttering, pause deliberately, breathe, then reattempt with easy onset. You're not fixing the stutter — you're changing your response to it.",
    steps: ['Speak naturally. When you stutter, let it happen.', 'After the stutter: STOP. Complete silence for 1-2 seconds.', 'Take one diaphragmatic breath.', 'Reattempt the word slowly with easy onset.', 'Continue speaking.'],
    practicePrompts: ['Tell me about something that happened this week.', 'Describe your favourite place in detail.', 'Explain how to make your favourite food.', 'Talk about someone you admire and why.'] },
  { id: 'pullout', title: 'Pull-Out Practice', icon: '🌊', description: "Mid-block intervention: when you feel yourself getting stuck, instead of pushing through, deliberately slow down and ease out of the tension.",
    steps: ['Start speaking. Allow a natural block to begin.', 'When you feel the block: SLOW DOWN (don\'t stop).', 'Reduce physical tension in your lips/tongue/jaw.', 'Ease out of the sound — smooth it, don\'t force it.', 'Continue at a slightly slower rate.'],
    practicePrompts: ['Tell me your full name and where you\'re from.', 'Describe the last film or show you watched.', 'Say 5 things you can see around you right now.', 'Tell me what you did yesterday morning to night.'] },
  { id: 'preparatory_set', title: 'Preparatory Set', icon: '🎯', description: "Before saying a feared word, take a breath and mentally prepare to begin it with easy onset — light contact, soft start, no rush.",
    steps: ['Identify a word you anticipate blocking on.', 'Take one small breath before the sentence.', 'Approach the word with deliberately light contact.', 'Start the word slowly, gently, with soft onset.', 'Let the rest of the sentence flow naturally.'],
    practicePrompts: ['Say your name, address, and phone number.', 'Introduce yourself as if to a new colleague.', 'Read the first paragraph of any article aloud.', 'Tell someone your name three different ways.'] },
  { id: 'voluntary_stutter', title: 'Voluntary Stuttering', icon: '⭐', description: "Stutter intentionally on fluent words. The most advanced and most powerful desensitisation technique in stuttering therapy.",
    steps: ['Choose a word you\'re NOT afraid of.', 'Stutter on it deliberately: p-p-please, or b-b-bring.', 'Maintain eye contact throughout.', 'Continue speaking as if nothing happened.', 'Repeat with 2-3 more words in the conversation.'],
    practicePrompts: ['Order something using a voluntary stutter on the item name.', 'Introduce yourself with a voluntary stutter on your name.', 'Ask a question with a voluntary stutter on the first word.', 'Tell a story with 3 planned voluntary stutters.'] },
]

export const METRONOME_PRESETS = [
  { label: 'Very slow (90 BPM)', bpm: 90, description: 'One syllable per beat. For maximum control.' },
  { label: 'Slow (110 BPM)', bpm: 110, description: 'Therapeutic pacing. Most effective range.' },
  { label: 'Moderate (130 BPM)', bpm: 130, description: 'Natural slow speech pace.' },
  { label: 'Near-normal (150 BPM)', bpm: 150, description: 'Building toward natural rate.' },
]

export const DAF_PRESETS = [
  { label: 'Light delay (50ms)', delay: 50, description: 'Slight awareness. Good starting point.' },
  { label: 'Moderate delay (100ms)', delay: 100, description: 'Clear effect. Most therapeutic range.' },
  { label: 'Strong delay (150ms)', delay: 150, description: 'Strong effect. Challenging but impactful.' },
  { label: 'Deep delay (200ms)', delay: 200, description: 'Maximum effect. Advanced practice.' },
]

// ═══════════════════════════════════════════════════════════════════════════════
// COMMUNICATION INTELLIGENCE ENGINE — Layer 1-7 implementation
// ═══════════════════════════════════════════════════════════════════════════════

// ── COMM SKILL DETECTOR (Layer 1) ────────────────────────────────────────────
export const detectCommSkill = (text) => {
  const t = text.toLowerCase()
  if (/\b(vocal warm.?up|hum|lip tril|tongue twister|warm.?up|resonan|chest voice|head voice|vibrat)\b/.test(t)) return 'vocal_warmup'
  if (/\b(projec|loud|volume|fill the room|quiet voice|too soft|can't hear|speak up)\b/.test(t)) return 'projection'
  if (/\b(resona|deep voice|chest|nasal|forward place|ring|richness|depth)\b/.test(t)) return 'resonance'
  if (/\b(articulat|diction|clear|crisp|mumbl|slur|pronounc|enunciat|consonant|vowel)\b/.test(t)) return 'articulation'
  if (/\b(pitch|monotone|vary|intonation|rise|fall|flat voice|boring|expressiv)\b/.test(t)) return 'vocal_variety'
  if (/\b(um|uh|like|you know|filler|filler word|err|hmm|pause|silence)\b/.test(t)) return 'filler_words'
  if (/\b(pace|speed|too fast|too slow|rat(e|ing)|rush|drag|timing|slow down|speed up)\b/.test(t)) return 'pacing'
  if (/\b(story|storytell|narrative|hook|anecdot|incident|opening|hook|carnegie|3.act|three act)\b/.test(t)) return 'storytelling'
  if (/\b(struct|organis|organiz|signpost|first.*second|outline|main point|clear message|one idea)\b/.test(t)) return 'structure'
  if (/\b(present|speech|talk|stage|audience|crowd|speak.*people|public speak)\b/.test(t)) return 'presentation'
  if (/\b(interview|job|hire|STAR|elevator pitch|professional|workplace|boss|colleague)\b/.test(t)) return 'professional'
  if (/\b(body language|gesture|eye contact|posture|stand|facial|nonverbal|presence|stagefright)\b/.test(t)) return 'body_language'
  if (/\b(listen|active listen|heard|empathy|reflect|paraphras|summariz|open question|validate)\b/.test(t)) return 'active_listening'
  if (/\b(confiden|nervou|anxious|scared|freeze|blank|mental block|self.conscious|imposter)\b/.test(t)) return 'confidence'
  if (/\b(impromptu|off.the.cuff|random topic|spontan|think on.*feet|no prep|unprepared)\b/.test(t)) return 'impromptu'
  if (/\b(networking|small talk|introduc|meet.*people|conversation|chat|rapport|connect)\b/.test(t)) return 'networking'
  return null
}

// ── COMM MEMORY KEYS ─────────────────────────────────────────────────────────
export const CommMemoryKeys = {
  SKILL_SCORES:    'comm_skill_scores',
  SKILL_HISTORY:   'comm_skill_history',
  FILLER_RATE:     'comm_filler_rate',
  LAST_PRACTICED:  'comm_last_practiced',
  USER_SAID_HARD:  'comm_user_said_hard',
  AVOIDED_SKILLS:  'comm_avoided_skills',
  BREAKTHROUGHS:   'comm_breakthroughs',
}

export const saveCommMemory = async (key, data) => setSetting(key, JSON.stringify(data))
export const loadCommMemory = async (key, fallback = null) => {
  try { const r = await getSetting(key); return r ? JSON.parse(r) : fallback } catch { return fallback }
}

export const updateCommSkillScore = async (skill, score) => {
  const scores = await loadCommMemory(CommMemoryKeys.SKILL_SCORES, {})
  const history = await loadCommMemory(CommMemoryKeys.SKILL_HISTORY, {})
  scores[skill] = score
  if (!history[skill]) history[skill] = []
  history[skill].push({ score, date: new Date().toISOString() })
  history[skill] = history[skill].slice(-20)
  await saveCommMemory(CommMemoryKeys.SKILL_SCORES, scores)
  await saveCommMemory(CommMemoryKeys.SKILL_HISTORY, history)
  const lastPracticed = await loadCommMemory(CommMemoryKeys.LAST_PRACTICED, {})
  lastPracticed[skill] = new Date().toISOString()
  await saveCommMemory(CommMemoryKeys.LAST_PRACTICED, lastPracticed)
}

export const getCommSkillProfile = async () => {
  const [scores, history, lastPracticed, fillerRate, userSaidHard, avoided] = await Promise.all([
    loadCommMemory(CommMemoryKeys.SKILL_SCORES, {}),
    loadCommMemory(CommMemoryKeys.SKILL_HISTORY, {}),
    loadCommMemory(CommMemoryKeys.LAST_PRACTICED, {}),
    loadCommMemory(CommMemoryKeys.FILLER_RATE, []),
    loadCommMemory(CommMemoryKeys.USER_SAID_HARD, []),
    loadCommMemory(CommMemoryKeys.AVOIDED_SKILLS, []),
  ])
  // Detect plateaus: skill with 3+ sessions and <5 score improvement
  const plateaus = Object.entries(history).filter(([skill, sessions]) => {
    if (sessions.length < 3) return false
    const recent = sessions.slice(-3).map(s => s.score)
    return Math.max(...recent) - Math.min(...recent) < 5
  }).map(([skill]) => skill)
  // Detect avoided skills: not practiced in 7+ days despite being mentioned
  const now = Date.now()
  const stale = Object.entries(lastPracticed).filter(([skill, date]) =>
    (now - new Date(date).getTime()) > 7 * 24 * 3600 * 1000
  ).map(([skill]) => skill)
  return { scores, history, lastPracticed, fillerRate, userSaidHard, avoided, plateaus, stale }
}

// ── COACHING MODE SELECTOR (Layer 5) ─────────────────────────────────────────
export const selectCoachingMode = (emotion, commSkill, sessionCount, recentScore) => {
  if (emotion === 'despair' || emotion === 'ashamed' || emotion === 'frustrated') return 'mirror'
  if (emotion === 'proud' || recentScore >= 85) return 'celebrate'
  if (sessionCount > 0 && recentScore < 50) return 'mirror'
  if (commSkill && sessionCount > 3) return 'challenge'
  return 'coach'
}

// ── COMM OFFLINE RESPONSE LIBRARY (Layer 4) ──────────────────────────────────
export const COMM_DR = {

  vocal_warmup: [
    "Vocal warm-up is not optional — it's as essential as a runner stretching before a race. Your vocal folds are muscles. They need blood flow, elasticity, and warmth before you demand peak performance from them.",
    "The best 5-minute warm-up: start with diaphragmatic breathing (2 min), then humming (feel it in your chest, then your nose), then lip trills (brrr — buzzing your lips), then tongue twisters slowly. This sequence progressively activates the four vocal systems.",
    "Morning voice is real — your vocal folds are literally swollen from horizontal rest and lack of hydration. That's why your voice sounds lower and rougher in the morning. Warm water, humming for 2 minutes, and slow speech for the first 30 minutes is the fix.",
    "Resonance warm-up: place your hand on your sternum and hum the lowest comfortable pitch. Feel the vibration? That's chest resonance — the source of vocal depth and authority. Now hum higher until you feel it move to your nose. That's head resonance. Great speakers use both.",
    "The single fastest vocal warm-up: 'mah-may-mee-moh-moo' repeated slowly at medium volume. This activates the lips, tongue, and jaw simultaneously while supporting the voice with breath. Do it 3 times and your voice is ready.",
    "Hydration is voice training. Your vocal folds need to be moist to vibrate efficiently — when dehydrated, they become rigid and produce a thinner, harsher tone. 8 glasses of water a day is vocal warm-up happening at a cellular level.",
  ],

  projection: [
    "Projection is not about volume — it's about support. The difference between shouting and projecting is that projection comes from the diaphragm while shouting comes from the throat. One is powerful and sustainable, the other damages your voice and sounds desperate.",
    "The room-fill technique: stand up straight, take a full diaphragmatic breath, and imagine your voice needs to reach the back wall — not because you're yelling, but because you're generously sharing sound. The intention changes the physics. Try it: speak to someone across the room using only breath support, no throat strain.",
    "The resonance trick for projection: hum until you feel your chest vibrate, then open your mouth and let that vibration turn into speech. You've just discovered forward placement — the technique that makes classical singers audible in 3,000-seat opera houses without microphones.",
    "Soft palate lift: yawn slightly (without opening your mouth fully). Feel the back of your mouth open up? That's your soft palate lifting. Speaking with a slightly lifted soft palate creates more space for sound to resonate and projects significantly more without extra effort.",
    "Volume without strain: think of your breath as the fuel and your vocal folds as the engine. More fuel (more breath support) = more power. Squeezing your throat to be louder is like pressing harder on a broken accelerator — it doesn't help and causes damage.",
    "Exercise: find a wall. Speak to the wall at normal volume. Move back one step and speak again at the same level of effort — just increase breath support. Keep moving back. You'll be surprised how far genuine breath-supported projection carries without any feeling of strain.",
  ],

  resonance: [
    "Your voice has three resonance chambers: the chest (gives depth and authority), the mouth (gives clarity and presence), and the head/nasal cavity (gives brightness and carrying power). Most untrained voices underuse chest resonance and overuse nasal resonance — which produces a thin, reedy sound.",
    "To develop chest resonance: put your hand on your sternum and say 'one, two, three' in your lowest comfortable pitch. Feel vibration? Good. Now keep that resonance but pitch slightly higher. You're learning to maintain chest resonance across your pitch range — this is what gives a voice weight.",
    "Forward placement: this is the technique that makes some voices cut through noise and distance. Imagine the sound collecting behind your front teeth, just above the gum line. Hum with that intention. Now speak. That slight forward focus adds 'ring' to the voice — a quality that carries without extra volume.",
    "The mask exercise: hum 'mmm' and let the sound vibrate in your lips and face. Feel the tingle? That's forward resonance. Now open slowly to 'mah' while maintaining that tingle. This transfers the buzzing resonance into vowels — the foundation of resonant speech.",
    "Nasal resonance check: hold your nose and say 'buh-buh-buh' (no nasal sounds). Now say 'muh-muh-muh' (nasal). You should feel much more vibration in your nose for the second. If you feel the same for both, you're probably nasalising vowels — a common resonance issue that makes voices sound thin.",
    "Rich vocal tone comes from relaxation, not effort. Tension in the neck, jaw, or tongue compresses the resonance chambers and damps the sound. The most resonant voices belong to people who have learned to produce sound with minimum physical effort — the throat open, the jaw loose, the body supported.",
  ],

  articulation: [
    "Articulation is the difference between being heard and being understood. You can project perfectly but if your consonants are lazy, your message is lost. The most common articulation issues: dropped final consonants (saying 'goin' instead of 'going'), imprecise 't' sounds, and vowels that run together.",
    "The consonant precision drill: say 'Peter Piper picked a peck of pickled peppers' slowly, with exaggerated precision on every 'p'. Feel your lips touching firmly for each one? Now bring that same precision to normal speech — toned down but present. That's crisp articulation.",
    "Jaw tension kills articulation. If your jaw is tight, your tongue has less freedom to move accurately. The jaw release exercise: drop your jaw completely open, waggle it side to side, then speak with a slightly more open mouth than usual. You'll immediately notice clearer articulation with less effort.",
    "The 'butter' test: say 'butter, butter, butter' clearly. Now say 'better, bitter, batter, butter' — four distinct words. If they sound the same, your tongue tip articulation needs work. The tongue tip for 't' should hit precisely at the ridge behind your upper teeth — not the teeth themselves.",
    "Vowel clarity: in connected speech, vowels often get swallowed — shortened to neutral 'uh' sounds. 'About' becomes 'ubout', 'today' becomes 'tduh'. Extending vowels slightly (not dramatically) and opening the mouth more for them restores clarity without sounding unnatural.",
    "The newspaper exercise: read one paragraph of a newspaper aloud with exaggerated precision — like a voice actor doing every word with full attention. Then read the next paragraph naturally. You'll notice that 'naturally' now has about 30% more precision than before the exaggerated run. This calibration effect is how articulation improves.",
  ],

  vocal_variety: [
    "Monotone is the single most effective way to lose an audience. Research shows attention drops measurably within 60 seconds of monotone speech. Vocal variety is not performance — it's the brain's survival mechanism. Varied input = interesting. Uniform input = tune out.",
    "The three levers of vocal variety: pitch (high/low), pace (fast/slow), and volume (loud/soft). Most speakers only vary one. The best speakers orchestrate all three simultaneously — slowing down AND dropping pitch AND lowering volume for an important point creates presence that's almost physical.",
    "Emphasis technique: choose one word per sentence that carries the most weight. Emphasise it by pausing before it, hitting it with slightly higher pitch, then dropping back to normal. 'The MOST important thing' vs 'The most IMPORTANT thing' — same words, completely different meaning.",
    "Strategic pause as variety: silence is a form of vocal variety. A 2-second pause before a key point is more powerful than any emphasis. It says: 'what I'm about to say matters.' Most speakers fill silence with sound because silence feels uncomfortable to them — but it feels like gravitas to the audience.",
    "The pitch range exercise: find your lowest comfortable note and hum it. Then slide slowly up to your highest comfortable speaking pitch. Your speaking range is between those two points. Most speakers habitually use about 20% of their available range. Try consciously using 60% and notice the difference.",
    "Emotional congruence: your vocal variety should match what you're saying. Excitement = faster pace, higher pitch, slightly louder. Gravity = slower, lower, quieter. The mistake many speakers make is using an upbeat, high-pitched voice for serious content — the vocal tone contradicts the words and the listener distrusts both.",
  ],

  filler_words: [
    "Here's what fillers actually do to your credibility: research shows that listeners rate speakers with frequent fillers as less knowledgeable, less confident, and less prepared — regardless of the quality of the content. A filler takes 0.3 seconds and costs you significant trust with every use.",
    "Why you use fillers: your brain generates speech faster than your mouth can produce it — when there's a gap between thought and articulation, anxiety fills it with sound. The solution is not to think faster. It's to become comfortable with silence while your brain catches up.",
    "The pause-replace method: every time you feel the urge to say 'um' or 'uh', take a breath instead. That's it. A breath does everything a filler does (gives you time to think) without the credibility cost. The breath also calms your nervous system slightly, which makes the next sentence come more easily.",
    "Filler awareness is the first step — you can't change what you can't hear. Ask someone to count your fillers in a conversation. Or record yourself for 2 minutes. Most people are shocked by the gap between how many fillers they think they use and how many they actually use.",
    "Common fillers by type: hesitation fillers (um, uh, er), discourse markers (like, you know, so, basically, right?), and filler phrases (kind of, sort of, I mean). Each category has a different cause. Hesitation fillers = thinking time. Discourse markers = seeking connection/agreement. Filler phrases = hedging conviction.",
    "The preparation solution: most fillers happen at transitions — between points, between sentences, between ideas. If you know what comes next, you don't need filler. Preparing your transitions ('The second thing is...', 'What that means for you is...') eliminates most fillers without having to consciously monitor your speech.",
    "Advanced filler elimination: record yourself, transcribe the fillers, and count them. Then set a personal target (reduce by 20%). Practice a 60-second talk on any topic. Listen back and count again. Research shows that this explicit awareness-feedback loop reduces filler rates by 40-60% within two weeks of daily practice.",
  ],

  pacing: [
    "Pace is one of the most powerful communication tools — and the most misused. Most anxious speakers go too fast (the brain is trying to 'get it over with'). Most bored speakers go too slow. The goal is intentional pace variation that matches the content.",
    "The speed-emphasis relationship: slow down for important information, speed up for context and examples. The listener's brain uses your pace as a signal for where to pay attention. When you slow down, you're saying 'this matters.' When you speed up, you're saying 'this is background.'",
    "How to slow down without sounding unnatural: don't make every syllable equal — that sounds robotic. Instead, extend vowels slightly on important words and honour natural phrase boundaries by pausing at commas and full stops. Your pace will feel more deliberate without sounding artificial.",
    "The pause is pace control: a 1-2 second pause between major points gives the audience time to absorb what you just said. This is not 'dead air' from the audience's perspective — it's processing time. Speakers who pause are rated as more thoughtful and more confident than those who rush.",
    "Anxiety and pace: when you're nervous, your breathing becomes shallow, your thoughts race, and your speech accelerates. The fix starts with breath. Taking one full diaphragmatic breath before speaking resets your pace to a manageable baseline. The breath literally creates a pause that pace depends on.",
    "Recording test: record 60 seconds of yourself speaking on any topic. Count the words. 130-150 words per minute is optimal for comprehension. 170+ is too fast for most listeners. 100- is too slow. Most anxious speakers are at 160-190. The recording number is objective in a way your own perception never is.",
  ],

  storytelling: [
    "Stories are remembered up to 22 times more effectively than isolated facts. This is not opinion — it's documented in neuroscience research on memory consolidation. When you tell a story, you activate not just the listener's language areas but their sensory cortex, motor cortex, and emotional centres simultaneously. Facts activate language areas only.",
    "The Carnegie formula: Incident (a vivid specific scene), Action (what you did or what happened), Benefit (what it meant, what changed). This is the minimum viable story. It's short enough for a 45-second anecdote and expandable to a 10-minute speech. Master this structure and every conversation becomes an opportunity.",
    "The five types of opening hooks — practise all five: (1) a provocative question that creates instant curiosity, (2) a dramatic statement that surprises, (3) a vivid scenario that puts the listener inside a scene, (4) a counterintuitive statistic that challenges assumptions, (5) a bold claim that demands to be justified. Your first sentence should always be one of these.",
    "Show don't tell — the most important storytelling rule: don't say 'I was terrified.' Say 'My hands were shaking so badly I couldn't hold the door handle.' The second version activates the listener's motor cortex — they physically simulate shaking hands. That's connection. The abstract statement creates no such experience.",
    "The callback: your most powerful story tool. Introduce a specific detail, phrase, or image early. Let the audience almost forget it. Bring it back at the end. The recognition creates a satisfaction response in the brain — listeners feel clever for making the connection, and the ending feels earned. This is why the best speeches feel 'complete'.",
    "Rule of three: ideas, examples, and arguments grouped in threes are processed most easily and remembered longest. 'I believe in honesty, kindness, and courage.' Not four things. Not two. Three. This is a cognitive bias you can exploit deliberately — structure everything in threes and your content feels inherently satisfying.",
    "Tension is the engine of all storytelling. Without tension, there is no story — just a sequence of events. Tension comes from a want + an obstacle. 'I wanted the job [want] but I had no experience [obstacle].' Every story, anecdote, and example needs this basic engine or the listener's brain drifts.",
    "The transition from story to point: the weakest version is 'And the lesson I learned was...' The strongest version is letting the story's resolution contain the point implicitly, then asking a question: 'Has that ever happened to you?' This invites the audience to complete the meaning themselves — and what we create ourselves, we remember far better.",
  ],

  structure: [
    "The one-idea rule: every great speech, presentation, or communication has one central idea — not three, not five. One. Everything else is evidence, context, or example in service of that one idea. If you can't state your core message in one clear sentence, you don't know what you're trying to say yet.",
    "Signposting: your audience cannot see your structure — you have to speak it. 'There are three things I want to cover. First...' gives the listener a cognitive map. Without signposting, content arrives as a stream and the listener's brain has to do extra work to organise it. That work costs attention.",
    "The 3-minute structure framework: Opening (30s) — your hook, your one-sentence central idea. Body (2min) — three pieces of evidence, examples, or arguments. Close (30s) — restate the central idea in a fresh way, call to action or memorable final image. Any message can be structured this way.",
    "The opening: your first 30 seconds determine whether people choose to stay present or mentally leave. Never start with 'Good evening, my name is, today I'll be talking about.' That wastes the most valuable real estate in the entire presentation. Start with the hook. Introduce yourself later if at all.",
    "The close: most speakers trail off — 'so yeah, that's basically it.' The close should be as strong as the opening. Callback to your hook, restate your central idea with fresh language, give one clear instruction or insight the audience can act on immediately. End on a period, not an ellipsis.",
    "Internal structure: each major point needs its own mini-structure: make the claim, give the evidence, show the implication. This three-step pattern (claim-evidence-implication) applied to every point makes content feel logically airtight and persuasive without requiring rhetorical tricks.",
  ],

  presentation: [
    "Stage fright is physiologically identical to excitement — elevated heart rate, heightened attention, physical arousal. Research shows that people who reframe pre-speech anxiety as excitement ('I'm excited' instead of 'I'm nervous') perform measurably better. The body state is the same. The interpretation changes everything.",
    "The 6Ps of presentation preparation: Purpose (what do I want the audience to do/think/feel?), People (who are they and what do they care about?), Place (what is the physical context?), Points (what are my 3 main points?), Proof (what evidence supports each?), Punch (what's my memorable close?). Work through all 6 before any significant presentation.",
    "Eye contact mechanics: pick one person, deliver one complete thought to them (a full sentence), move to someone else. Repeat. This creates connection across the whole room. The mistake is scanning — moving the eyes continuously without landing anywhere. Scanning looks nervous. Purposeful connection looks confident.",
    "Gesture from the elbows, not the wrists. Small wrist movements look nervous and uncertain. Full arm gestures from the elbow look authoritative and natural. Let your hands be visible when speaking — hands hidden at the sides or behind the back create unease in the audience (the instinct is ancient: we trust people whose hands we can see).",
    "The pre-talk ritual: 2 minutes before you speak, stand alone in a power posture (standing tall, arms slightly spread, breathing deeply). Research shows this raises testosterone and lowers cortisol within 2 minutes. Your body chemistry changes your psychological state — use it deliberately.",
    "Recovery from mistakes: when you lose your place, go blank, or say something wrong, the worst thing you can do is apologise extensively. Audiences don't notice 90% of speaker mistakes. A brief pause, a breath, and continuing with confidence is invisible to the audience. An extensive apology draws attention to the error and signals a lack of resilience.",
    "The 10-10-10 rule for presentation anxiety: will this matter in 10 minutes? 10 months? 10 years? Most presentation stakes feel enormous in the moment and evaporate quickly. The audience came wanting you to succeed. A neutral room is a friendly room — they're not adversaries.",
  ],

  professional: [
    "The STAR method is the gold standard for behavioural interview answers: Situation (the context), Task (what you needed to do), Action (specifically what YOU did — not 'we'), Result (the measurable outcome). The most common mistake is spending 80% on situation and task, leaving no time for the most important part — your action and its results.",
    "The elevator pitch formula: one sentence about who you are, one sentence about what you do in concrete terms, one sentence about the value you create or the problem you solve. 30 seconds maximum. The mistake is listing job titles. The differentiator is describing impact.",
    "Difficult interview questions are not traps — they're opportunities to show self-awareness and growth. 'Greatest weakness' answered well: name a genuine weakness (not 'I work too hard'), describe what you've done to address it, show current status. This demonstrates honesty and proactive development — exactly what good employers want.",
    "Professional communication is largely about managing expectations and status. Confidence comes not from certainty about outcomes but from certainty about your own competence and values. 'I don't know, but I'll find out and come back to you by Friday' is more professional than a confident wrong answer.",
    "Difficult conversations at work: prepare your opening sentence in advance. The format that works best: 'I want to talk about [specific situation]. I noticed [specific observable behaviour]. The impact on me/the team is [specific impact]. Can we discuss [desired change]?' This structure avoids blame, focuses on facts, and opens a dialogue.",
    "Negotiation communication: the person who speaks first names a number loses leverage in most negotiations. Before any number is mentioned, establish value — what you bring, what you've done, what the market rate is. Then use silence after naming your number. Silence is negotiation's most powerful tool.",
  ],

  body_language: [
    "Vanessa Van Edwards' research found that people who watched TED talks on mute rated speakers almost identically to those who watched with sound — meaning body language carries as much information as words. The strongest predictor of high speaker ratings was volume of hand gestures. More gesture = more engagement.",
    "Open vs. closed body language: arms crossed, shoulders rounded, head down = closed (signals threat, discomfort, or submission). Arms open, shoulders back, chin level = open (signals confidence, safety, engagement). Audiences unconsciously mirror the speaker's physical state — if you're closed, they feel closed.",
    "Eye contact is a rapport builder and a power signal simultaneously. The rule: 50% of the time while speaking (direct engagement), 70% while listening (shows full attention). Too little = evasive, untrustworthy. Too much = aggressive, intimidating. Natural rhythm — one person per thought — reads as warm confidence.",
    "Gesture specificity: pointing fingers register as aggressive. Open hand gestures (palm up = offering, palm down = asserting) are authoritative without aggression. Illustrative gestures that physically demonstrate your words (arms wide for 'huge', fingers close for 'small') activate the listener's motor cortex and make content more memorable.",
    "Nervous gestures to eliminate: self-touching (touching face, hair, neck) is called 'adaptor' behaviour and signals anxiety. Swaying or shifting weight signals restlessness. Repetitive gestures become invisible (the listener's brain habituates and stops processing them). None of these are fatal — just reduce them and the overall signal improves significantly.",
    "Posture and breath are linked. Poor posture (collapsed chest, rounded shoulders) physically compresses the diaphragm — making deep breath impossible and therefore making vocal projection impossible. Good posture literally changes what your voice can do. Stand tall not for appearance but for function.",
    "Facial congruence: your face must match your content. The most common disconnect: a serious point delivered with a nervous smile (the smile is a threat-response, not happiness). Smiling while delivering good news = congruent. Smiling while delivering difficult feedback = confusing and untrustworthy.",
  ],

  active_listening: [
    "Active listening is a skill, not an attitude. Carl Rogers identified the six core techniques in 1957: restating (feeding back the exact words to confirm facts), paraphrasing (restating in your own words to show understanding), summarising (condensing the key points), reflecting emotions (naming the feeling you hear), open questions (questions that can't be answered yes/no), and validating (acknowledging the speaker's experience without necessarily agreeing).",
    "The most powerful active listening technique most people never use: reflecting emotions. Instead of 'I understand', say 'It sounds like you're frustrated by how long this has taken.' Naming the emotion back does two things: it shows you're listening at the level of feeling, not just content; and it gives the speaker a chance to clarify ('Yes, frustrated — and also worried about...'). This deepens connection faster than anything else.",
    "The listening killer is premature advice. When someone shares a problem and you immediately offer a solution, you've interrupted their processing and signalled that their emotions were just a detour to the 'real' conversation (the practical solution). Listen fully. Reflect emotion. Ask 'what would be most helpful — to think it through together, or to brainstorm solutions?' Let them choose.",
    "Open vs. closed questions: 'Did the meeting go well?' (closed — yes/no) vs. 'How did the meeting go?' (open — invites narrative). Closed questions terminate conversations. Open questions unlock them. The best questions are open, specific, and genuinely curious. 'What surprised you most about that?' is a masterpiece of an open question.",
    "The 70-30 rule of good conversation: listen 70% of the time, speak 30%. Most people invert this ratio — especially in anxious or status-loaded situations. The paradox is that people who listen more are rated as better conversationalists by the people they talk with. Listening is not passivity. It is generous, active presence.",
    "Summarising as a power move: at the end of a complex or emotional conversation, say: 'Let me make sure I understood. You said [key point]. You felt [emotion]. And what you need from me is [request]. Did I get that right?' This takes 20 seconds and transforms your relationship with anyone you do it with.",
  ],

  confidence: [
    "Speaking confidence is not a personality trait — it is a skill built through systematic exposure to feared situations. Research on exposure therapy for public speaking anxiety shows that the fear response diminishes measurably after repeated exposure, even without any change in skill level. Showing up is the therapy.",
    "Reframe anxiety as excitement: before a challenging speaking situation, say to yourself (out loud if possible) 'I'm excited.' This is not positive thinking — it's physiology. Anxiety and excitement are virtually identical physiological states. The interpretation is the only difference. Research shows this reframe genuinely changes performance outcomes.",
    "The confidence-competence loop: confidence → action → experience → competence → more confidence. The only way in is action. You cannot think your way to confidence. You cannot wait until you feel ready. Action precedes readiness in every domain of skill development — speaking included.",
    "Imposter syndrome in communication: the feeling that you're not qualified to speak, that others will see through you, that your ideas aren't worth saying. Research shows this is nearly universal — including among highly experienced communicators. The difference is not absence of the feeling. It's speaking anyway.",
    "Self-talk and performance: internal criticism before and during speaking ('I'm terrible at this', 'everyone's judging me') consumes exactly the cognitive resources you need for communication. The antidote is not false positivity — it's neutral self-observation: 'I notice I'm nervous. That's normal. Continue.'",
    "The physiology of confidence: posture, breath, and movement precede confidence rather than follow it. Standing tall, breathing deeply, and moving with intention create physiological changes (cortisol down, testosterone up) within 2 minutes. The body leads and the mind follows. Use the body first.",
    "Consistent small wins: the fastest path to speaking confidence is identifying situations slightly above your comfort level and systematically entering them. Not giant leaps — one rung up each time. This graduated exposure is how every performance skill is built, from sports to music to public speaking.",
  ],

  impromptu: [
    "The PREP formula for impromptu speaking: Point (state your position in one sentence), Reason (give the main reason), Example (a specific story, fact, or case), Point (restate your position). You can deploy this structure within 2 seconds of being asked anything. It's the foundation of thinking on your feet.",
    "Buying time gracefully: 'That's a great question — let me think about that for a moment.' Then actually pause and think. This is not weakness. It signals that you take the question seriously enough to consider it. The 3-second thoughtful pause is far more credible than an immediate but scattered answer.",
    "The bridge technique for difficult questions: when asked something you can't or don't want to answer directly, acknowledge the question, then bridge to what you can say. 'That's an important area. What I can tell you is...' This is not evasion — it's focus. You're redirecting to your strongest ground.",
    "Impromptu structure without PREP: any topic can be addressed with the three-question framework. What is it? Why does it matter? What should we do about it? These three questions generate a complete, structured response on almost any subject with zero preparation.",
    "The random topic drill: set a timer for 60 seconds. Open to a random word in a dictionary (or use a random word app). Speak on that word for the full minute using PREP or the three-question framework. Do this daily for two weeks and your impromptu speaking ability will change more than most formal courses deliver.",
    "Thinking out loud: the biggest impromptu mistake is internal processing ('ummm') while you think. Instead, speak your thinking process: 'I'm going to approach this from two angles — first the practical side, then the human side.' This sounds purposeful rather than lost, and the speaking itself often organises your thoughts faster than silent internal processing.",
  ],

  networking: [
    "The greatest networking insight: be genuinely curious. The people who are remembered after a networking event are not those who talked most or pitched hardest — they're the ones who asked the most interesting questions and listened most carefully. Curiosity is the social skill that makes everything else easier.",
    "Conversation architecture: every great conversation has a natural arc. Opening (establish connection), exploring (find shared territory), deepening (go below surface), closing (exchange details or next step). Most networking conversations stall at 'exploring' because neither party knows how to deepen. The move is: 'What's behind that for you?'",
    "The introduction formula: 'I'm [name]. I [what you do in concrete, relatable terms] for [who you help].' Not 'I'm in marketing.' But 'I help small businesses tell their story online so they stop losing customers to competitors they're actually better than.' The second version invites a real conversation. The first invites a polite nod.",
    "Small talk is not shallow — it's a trust-building ritual. Before two people can discuss anything meaningful, they need to establish that the environment is safe and that the other person is friendly. Small talk does this. 'What brought you to this event?' is a question that launches 90% of meaningful conversations from a small talk start.",
    "Follow-up is where networking actually happens: 90% of networking value is captured in the 48 hours after meeting someone, not during the event. Send a message within 24 hours referencing something specific from your conversation. Specificity proves you were genuinely present.",
    "Active listening in networking: most people at networking events are waiting for their turn to speak. Being someone who actually listens — reflecting back, asking follow-up questions, remembering what was said — is so rare that it makes you completely memorable. The listener at a networking event is always the most interesting person in the room.",
  ],

  // COACHING MODES — mirror, coach, challenge, celebrate
  mirror_comm: [
    "I hear you. Before we go anywhere — what you're describing sounds genuinely difficult. Tell me more about what specifically happened.",
    "Let's sit with that for a second. You said '{quote}' — which part of that bothers you most?",
    "That sounds like a real moment. What was going through your mind when it happened?",
    "I'm not going to skip past that. What you just described takes courage to even name. What do you need from me right now — to be heard, or to work on it?",
    "The gap between how you wanted to sound and how you sounded — that gap is uncomfortable. But it's also data. What did you notice?",
  ],
  coach_comm: [
    "Here's what I'd focus on specifically: {specific_tip}. Try it in your next conversation — one instance, deliberately applied.",
    "The technique that applies most directly to what you just described is {technique}. Here's exactly how to practice it today.",
    "You're working on the right skill. The specific refinement that would move you forward is {refinement}.",
    "Based on what you've shared, your strongest area right now is {strength}. The place where deliberate practice would have the highest return is {growth_area}.",
  ],
  challenge_comm: [
    "I want to push you slightly here — you've been working on {skill} for a while now. What would it look like to take this to the next level?",
    "You've got the fundamentals of {skill} in place. The next challenge is applying it under pressure — in a real situation, not just practice. What's the real-world opportunity this week?",
    "Here's my honest read: {honest_observation}. You're capable of more than you're currently demanding of yourself in this area.",
    "The comfort zone feels like safety, but in communication skills, it's actually stagnation. What's the thing you've been avoiding practising?",
  ],
  celebrate_comm: [
    "Stop for a second. What you just described — that's a real breakthrough. Don't rush to the next thing. Let that land.",
    "That took courage and skill. Both. Not just one. The courage to try AND the skill to execute — that's the combination that makes it real.",
    "I want you to remember exactly how that felt. Not the technique — the feeling of communicating the way you wanted to. That feeling is available to you again.",
    "This is the moment you look back on. Not the practice sessions — this. When it actually worked in a real situation.",
  ],

  // PLATEAU responses
  plateau_comm: [
    "I've noticed your {skill} scores haven't changed much over the last few sessions. That's not failure — it's a signal that the current practice approach has given you everything it can. Time for a different angle.",
    "You've hit a plateau in {skill}. This is normal and actually means you've absorbed the basics. What usually breaks a plateau is practising in a higher-stakes situation than you're used to — more pressure, more transfer.",
    "Same score three sessions in a row on {skill}. Two possibilities: the technique is consolidated and you need harder challenges, or there's a specific sub-skill causing the ceiling. Let's figure out which it is. What feels most resistant when you're doing this?",
  ],

  // PATTERN NAMING
  pattern_comm: [
    "I've noticed you come back to {practiced_skill} often — and you're getting good at it. But I've also noticed you haven't touched {avoided_skill} in a while. That gap feels intentional. Is {avoided_skill} something you're avoiding?",
    "You've worked on {practiced_skill} consistently. The next unlock for your communication overall is probably {avoided_skill} — it's the area that would compound everything else. Want to try it today?",
    "Pattern I'm seeing: strong progress on {strength}, recurring difficulty with {weakness}. The difficulty isn't random — it's pointing at something specific. What's your read on why {weakness} feels hard?",
  ],
}

// ── MAIN INTELLIGENT COMM RESPONSE FUNCTION ──────────────────────────────────
export const getIntelligentCommResponse = async (userText, profile) => {
  const emotion = detectEmotion ? detectEmotion(userText) : 'neutral'
  const commSkill = detectCommSkill(userText)
  const memory = await buildUserMemory(profile)
  const commProfile = await getCommSkillProfile()
  const name = profile?.name || 'friend'
  const sessions = memory.totalSessions || 0

  // Priority 1: Emotion first (mirror mode)
  if (['despair', 'ashamed', 'frustrated'].includes(emotion)) {
    return pickCommRandom(COMM_DR.mirror_comm)
      .replace('{quote}', userText.slice(0, 40))
  }

  // Priority 2: Skill-specific deep response
  if (commSkill && COMM_DR[commSkill]) {
    const pool = COMM_DR[commSkill]
    const coachingMode = selectCoachingMode(emotion, commSkill, sessions, commProfile.scores[commSkill] || 50)

    // Plateau detection
    if (commProfile.plateaus.includes(commSkill)) {
      return pickCommRandom(COMM_DR.plateau_comm).replace('{skill}', commSkill.replace(/_/g, ' '))
    }

    // Pattern naming
    if (commProfile.stale.length > 0 && sessions > 5) {
      const avoidedSkill = commProfile.stale[0]
      if (avoidedSkill !== commSkill) {
        return pickCommRandom(COMM_DR.pattern_comm)
          .replace(/{practiced_skill}/g, commSkill.replace(/_/g, ' '))
          .replace(/{avoided_skill}/g, avoidedSkill.replace(/_/g, ' '))
          .replace(/{strength}/g, commSkill.replace(/_/g, ' '))
          .replace(/{weakness}/g, avoidedSkill.replace(/_/g, ' '))
      }
    }

    if (coachingMode === 'celebrate') return pickCommRandom(COMM_DR.celebrate_comm)
    if (coachingMode === 'challenge') return pickCommRandom(COMM_DR.challenge_comm)
      .replace('{skill}', commSkill.replace(/_/g, ' '))
      .replace('{honest_observation}', 'you know what you need to do — you just need to do it in a harder situation')

    return pickCommRandom(pool)
  }

  // Priority 3: Proud / celebration
  if (emotion === 'proud') return pickCommRandom(COMM_DR.celebrate_comm)

  // Priority 4: General comm encouragement
  return pickCommRandom(COMM_DR.confidence)
}

const pickCommRandom = (pool) => {
  if (!pool || !pool.length) return "Tell me more about what you're working on."
  return pool[Math.floor(Math.random() * pool.length)]
}

// Expose detectEmotion for comm engine (re-export reference)
const detectEmotion = (text) => {
  const t = text.toLowerCase()
  if (/\b(scared|terrif|anxious|nervous|afraid|fear|panic|dread|worry)\b/.test(t)) return 'anxious'
  if (/\b(frustrated|annoyed|angry|hate|awful|terrible|worst|stuck|impossible)\b/.test(t)) return 'frustrated'
  if (/\b(sad|upset|depressed|hopeless|give up|quit|pointless|useless|broken)\b/.test(t)) return 'despair'
  if (/\b(happy|great|amazing|awesome|proud|did it|succeeded|nailed|yes|finally)\b/.test(t)) return 'proud'
  if (/\b(tired|exhausted|drained|worn|over it|enough|done)\b/.test(t)) return 'exhausted'
  if (/\b(embarrass|shame|humiliat|laughed at|mocked|judged|weird|freak)\b/.test(t)) return 'ashamed'
  return 'neutral'
}

// ── COMM CURRICULUM ──────────────────────────────────────────────────────────
export const COMM_CURRICULUM = {
  voice_lab: {
    id: 'voice_lab', title: 'Voice Lab', icon: '🎙️', color: 'var(--aqua)',
    desc: 'Master your vocal instrument — the foundation of all communication',
    modules: [
      { id: 'warmup', title: 'Daily Warm-Up', duration: '5 min', exercises: [
        { title: 'Diaphragmatic breath', instruction: 'Hand on belly. Breathe in — belly expands first, chest stays still. Breathe out slowly. 5 reps.', tip: 'Your belly moves, not your chest. This activates your breathing engine.' },
        { title: 'Humming cascade', instruction: 'Hum "mmm" starting at your lowest pitch. Slowly slide up to your highest. Repeat 3 times. Feel vibration in chest, then face.', tip: 'You\'re activating both chest and head resonance simultaneously.' },
        { title: 'Lip trills', instruction: 'Press lips together loosely. Push air through them to make a "brrr" sound. Sustain for 5 seconds. Repeat 4 times.', tip: 'Lip trills warm the vocal folds gently — like stretching before exercise.' },
        { title: 'Tongue stretches', instruction: 'Extend your tongue as far as possible downward. Hold 3 seconds. Then as far right, then left, then up. Repeat twice.', tip: 'Tongue tension kills articulation. This releases it.' },
        { title: 'Resonance placement', instruction: 'Say "mah-may-mee-moh-moo" slowly. Feel the resonance. Now say each vowel imagining the sound collecting behind your front teeth.', tip: 'Forward resonance placement = clearer, more present voice.' },
      ]},
      { id: 'projection', title: 'Projection Training', duration: '8 min', exercises: [
        { title: 'The wall exercise', instruction: 'Stand 2 metres from a wall. Speak normally to it. Step back 1 metre and speak at the same effort level — just increase breath support. Repeat stepping back twice more.', tip: 'Projection is breath-powered, not throat-powered.' },
        { title: 'Breath-powered volume', instruction: 'Say "go" at a whisper. Then at conversation volume. Then projecting to fill a large room — but feel it come from your belly, not your throat.', tip: 'The breath is the engine. The throat is just a tube.' },
        { title: 'Sustained projection', instruction: 'Take a full diaphragmatic breath. Project "aaaaah" as you exhale, maintaining consistent volume until the breath runs out. How long did it last?', tip: 'Aim for 8+ seconds. This builds breath capacity for sustained speech.' },
      ]},
      { id: 'resonance', title: 'Resonance Depth', duration: '6 min', exercises: [
        { title: 'Chest resonance feel', instruction: 'Place both hands on your sternum. Hum your lowest note. Feel the vibration under your hands. Now speak "one, two, three" maintaining that chest vibration.', tip: 'That chest vibration = authority. Train yourself to feel it always.' },
        { title: 'The mask buzz', instruction: 'Hum "mmm" and feel your lips tingle. Open slowly to "mmm-ah" keeping the tingle. This is forward resonance — the quality that carries.', tip: 'Resonance placement in the "mask" (lips/nose area) is what makes voices memorable.' },
        { title: 'Voice richness builder', instruction: 'Say "hello" with your normal voice. Then with a completely relaxed jaw, open soft palate (slight yawn), and forward placement. Notice the difference.', tip: 'Three things at once: open jaw + lifted soft palate + forward buzz = rich voice.' },
      ]},
      { id: 'articulation', title: 'Articulation Bootcamp', duration: '10 min', exercises: [
        { title: 'Tongue twisters — Level 1', instruction: 'She sells seashells by the seashore. Say it 3 times: first slowly with exaggerated precision, then at natural speed with maintained precision.', tip: 'The slow precise version calibrates your mouth. The natural speed uses that calibration.' },
        { title: 'Tongue twisters — Level 2', instruction: 'Red lorry, yellow lorry. Peter Piper picked a peck. Unique New York. 3 times each, no errors.', tip: 'Each targets different articulation muscles. Feel which one is hardest — that\'s your weakness.' },
        { title: 'Tongue twisters — Level 3', instruction: 'How much wood would a woodchuck chuck if a woodchuck could chuck wood? The sixth sick sheikh\'s sixth sheep\'s sick. No stopping, no errors.', tip: 'At this level you\'re training motor automaticity — the same process that makes sports skills automatic.' },
        { title: 'Final consonant precision', instruction: 'Say these pairs clearly: "plan / plane", "ban / band", "wi / with". Focus on fully completing every final consonant before moving to the next word.', tip: 'Dropped final consonants are the most common articulation issue. This directly targets it.' },
        { title: 'Vowel distinction', instruction: 'Say clearly: "bit / beat / bat / but / boot". Each vowel should be distinct. Record yourself and listen back.', tip: 'Unclear vowels make speech hard to understand — especially for non-native speakers or in noisy environments.' },
      ]},
      { id: 'variety', title: 'Vocal Variety', duration: '7 min', exercises: [
        { title: 'Pitch slide', instruction: 'Start at your lowest comfortable pitch. Slide smoothly up to your highest over 5 seconds. Then back down. Repeat 3 times.', tip: 'You\'re exploring your available range. Most speakers use 20% of it. You have far more.' },
        { title: 'The emphasis game', instruction: 'Say this sentence 5 times, each time emphasising a different word: "I never said she stole the money." Notice how the meaning changes completely.', tip: 'Emphasis is meaning. Deliberate emphasis practice teaches the brain to use it intentionally.' },
        { title: 'Pace control', instruction: 'Say this at half speed: "The most important thing I want you to know is this." Then say the same sentence at normal speed. The slow version should feel deliberate, not unnatural.', tip: 'Slowing for important points is the most basic variety technique. It works every time.' },
        { title: 'Volume dynamics', instruction: 'Tell a 30-second story. Start at normal volume. Drop to near-whisper for one key moment. Return to normal. Notice how the quiet moment creates intensity.', tip: 'Counterintuitively, going quieter often creates more impact than going louder.' },
      ]},
    ],
  },

  filler_eliminator: {
    id: 'filler_eliminator', title: 'Filler Eliminator', icon: '🚫', color: 'var(--rose)',
    desc: 'Detect, understand, and systematically eliminate filler words',
    fillerWords: ['um', 'uh', 'er', 'ah', 'like', 'you know', 'basically', 'literally', 'actually', 'so', 'right', 'okay so', 'kind of', 'sort of', 'i mean'],
    exercises: [
      { title: '60-second filler audit', instruction: 'Record yourself talking about your day for 60 seconds. Count every filler. That number is your baseline — the only score that matters is beating it.', tip: 'Most people are shocked. The awareness alone reduces fillers by 20%.' },
      { title: 'Pause replace drill', instruction: 'Speak for 60 seconds on any topic. Every time you feel a filler coming — stop completely. Breathe. Continue. The pause is your new "um".', tip: 'A silent pause sounds like thought. A filler sounds like noise. Same function, completely different perception.' },
      { title: 'Rubber band method', instruction: 'Wear a rubber band on your wrist. Every time you use a filler in the next conversation, snap it gently. Physical feedback accelerates awareness.', tip: 'The physical sensation creates immediate association. This works in as few as 3 conversations.' },
      { title: 'Transition scripting', instruction: 'List your 3 main speaking transitions: how you move from point A to B, B to C, and to your close. Script them word for word. Fillers love to live at transitions.', tip: 'Knowing exactly what comes next eliminates the thinking gap where fillers occur.' },
    ],
  },

  storytelling_studio: {
    id: 'storytelling_studio', title: 'Storytelling Studio', icon: '📖', color: 'var(--violet)',
    desc: 'Build stories that are remembered 22x longer than facts',
    frameworks: [
      { id: 'carnegie', title: 'Carnegie Formula', steps: ['Incident', 'Action', 'Benefit'], desc: 'The minimum viable story. 45 seconds to 10 minutes.' },
      { id: 'three_act', title: '3-Act Structure', steps: ['Hook', 'Tension', 'Resolution'], desc: 'Universal story architecture. Used in every medium.' },
      { id: 'star', title: 'STAR Method', steps: ['Situation', 'Task', 'Action', 'Result'], desc: 'Professional context. Interviews, case studies.' },
      { id: 'prep', title: 'PREP Formula', steps: ['Point', 'Reason', 'Example', 'Point'], desc: 'Impromptu speaking. Deploys in 2 seconds.' },
    ],
    hookTypes: [
      { id: 'question', title: 'Provocative question', example: '"What would you do if you had 30 seconds to change someone\'s mind forever?"', when: 'When you want immediate engagement and the audience to lean in.' },
      { id: 'bold', title: 'Bold statement', example: '"Everything you\'ve been told about public speaking is wrong."', when: 'When you want to challenge assumptions and create intrigue.' },
      { id: 'stat', title: 'Surprising statistic', example: '"93% of communication is nonverbal — before you say a word, your audience has already decided."', when: 'When data will land powerfully with this specific audience.' },
      { id: 'scene', title: 'Vivid scene', example: '"It\'s 2am. The presentation is in 6 hours. And I\'ve just realised my entire first section is completely wrong."', when: 'When you want emotional connection and a "I\'ve been there" response.' },
      { id: 'claim', title: 'Counterintuitive claim', example: '"The less you prepare your exact words, the better your speech will be."', when: 'When you want the audience thinking "wait, really?" — guaranteed attention.' },
    ],
    drills: [
      { title: '30-second story', instruction: 'Tell a real story from your life in 30 seconds. Use Carnegie: Incident → Action → Benefit. No rambling. Clock it.', metric: 'Under 35 seconds, clear benefit statement.' },
      { title: '60-second story', instruction: 'Expand to 60 seconds. Add detail to the incident. Make the action more specific. Make the benefit more personal.', metric: 'Vivid incident, specific action, resonant benefit.' },
      { title: 'Show don\'t tell', instruction: 'Tell a moment when you felt proud. Without using the word "proud" or any emotion word. Force description only.', metric: 'No abstract emotion words. Sensory detail only.' },
      { title: 'The callback', instruction: 'Start with a specific image or phrase. Tell a 60-second story. End by returning to that exact image or phrase.', metric: 'Opening image reappears at close with new meaning.' },
      { title: 'Hook drill — all five types', instruction: 'Take one topic (e.g. "my morning routine"). Write an opening line using each of the 5 hook types. Say each one aloud.', metric: 'Each hook should create genuine curiosity in a listener.' },
    ],
  },

  presentation_lab: {
    id: 'presentation_lab', title: 'Presentation Lab', icon: '🎯', color: 'var(--amber)',
    desc: 'From 30-second impromptu to polished 10-minute talks',
    impromptTopics: [
      'What is the most important skill no one teaches?', 'Describe your perfect day in 60 seconds.',
      'What would you tell your 16-year-old self?', 'What\'s a belief you hold that most people disagree with?',
      'Describe failure you learned the most from.', 'What does leadership mean to you?',
      'What would you change about education?', 'Describe a moment that changed how you see the world.',
      'What\'s something you\'ve changed your mind about?', 'What do you want to be remembered for?',
      'Describe a time you had to make a hard decision.', 'What\'s the best advice you\'ve ever received?',
      'What\'s something most people misunderstand about you?', 'Describe a skill you want to master and why.',
      'What would you do with one extra hour every day?',
    ],
    drills: [
      { id: '30s_impromptu', title: '30-Second Impromptu', duration: 30, desc: 'Random topic. PREP structure. No pausing to plan.', structure: 'PREP' },
      { id: '60s_impromptu', title: '60-Second Talk', duration: 60, desc: 'Random topic. Carnegie structure. One story.', structure: 'Carnegie' },
      { id: '90s_structured', title: '90-Second Structured', duration: 90, desc: 'Topic you choose. Hook + 2 points + close.', structure: '3-Act' },
      { id: 'opening_30', title: 'Opening 30 Seconds', duration: 30, desc: 'For any talk you\'re planning. Just the hook and setup.', structure: 'Hook' },
      { id: 'power_pause', title: 'Power Pause Practice', duration: 60, desc: '60 seconds. Every sentence must end with a full 2-second pause.', structure: 'Pause' },
    ],
  },

  body_language_lab: {
    id: 'body_language_lab', title: 'Presence Lab', icon: '👁️', color: 'var(--jade)',
    desc: 'The nonverbal signals that communicate before you speak',
    scienceCards: [
      { title: 'Gestures predict speaker ratings', body: 'TED talk research found that viewers rating speakers on mute produced nearly identical results to viewers watching with sound. The biggest predictor of high ratings was volume of hand gestures — more gesture = more perceived engagement.', action: 'Use open-hand gestures from the elbows. Visible hands build trust.' },
      { title: 'Eye contact — the 50/70 rule', body: 'Research recommends 50% eye contact while speaking (confident engagement) and 70% while listening (shows full attention). Direct eye contact for too long reads as aggression. Natural rhythm — one person per complete thought — reads as warm authority.', action: 'Pick one person, finish one thought, move on. Never scan.' },
      { title: 'Posture changes chemistry', body: 'Research shows that 2 minutes in a power posture (open, expansive) measurably lowers cortisol and raises testosterone. Your body position literally changes your hormone levels — before you\'ve said a word.', action: 'Stand with weight even, shoulders back, chin level for 2 min before speaking.' },
      { title: 'The trust signal of visible hands', body: 'Evolutionary psychology: humans instinctively trust people whose hands they can see. Hidden hands (behind the back, in pockets) trigger unconscious wariness. Visible, open hands create immediate rapport.', action: 'Keep hands visible and use open palm gestures when making points.' },
      { title: 'Congruence is everything', body: 'When your facial expression doesn\'t match your words (smiling while delivering bad news), listeners experience cognitive dissonance and trust neither signal. Congruence between message and nonverbal is more important than either alone.', action: 'Match your face to your content. Serious content = serious face. Joy = genuine smile.' },
    ],
    drills: [
      { title: 'Mirror session', instruction: 'Stand in front of a mirror. Deliver 60 seconds on any topic. Watch your gestures. Are they from the elbows? Open palm? Or small wrist movements?', metric: 'Gestures from elbows, open palm, visible throughout.' },
      { title: 'Eye contact practice', instruction: 'In your next conversation, consciously deliver each sentence to one person (or spot on the wall) before moving. Count how many times you lose track.', metric: 'Each complete thought delivered to one focus point.' },
      { title: 'Power posture pre-talk', instruction: 'Before your next challenging conversation or presentation: 2 minutes standing tall, feet shoulder-width, arms slightly out, breathing deeply. Do this alone. Then go.', metric: 'Do it. The chemistry does the work.' },
      { title: 'Gesture awareness', instruction: 'Record a 60-second talk. Watch it on mute. What do your hands communicate? Are they helping or distracting?', metric: 'Gestures add meaning, not noise.' },
    ],
  },

  active_listening_lab: {
    id: 'active_listening_lab', title: 'Listening Lab', icon: '👂', color: '#a78bfa',
    desc: 'The skill that makes you the most interesting person in any room',
    techniques: [
      { id: 'restate', title: 'Restating', desc: 'Repeat exact key words back: "So you\'re saying the deadline is Friday?"', purpose: 'Confirms facts. Shows you heard precisely.' },
      { id: 'paraphrase', title: 'Paraphrasing', desc: 'Restate in your own words: "It sounds like the main issue is the timeline, not the budget."', purpose: 'Shows understanding. Allows correction.' },
      { id: 'summarise', title: 'Summarising', desc: '"Let me make sure I understand — you said X, felt Y, and need Z. Did I get that right?"', purpose: 'End of complex conversations. Builds deep trust.' },
      { id: 'reflect_emotion', title: 'Reflecting emotion', desc: '"It sounds like you\'re frustrated by how long this has taken."', purpose: 'The most powerful technique. Shows you listen at the level of feeling.' },
      { id: 'open_questions', title: 'Open questions', desc: '"What surprised you most about that?" vs "Was it good?" (closed)', purpose: 'Unlocks conversation. Invites narrative. Shows genuine curiosity.' },
      { id: 'validate', title: 'Validating', desc: '"That makes complete sense given what you\'ve been through."', purpose: 'Acknowledges experience without needing to agree. Builds safety.' },
    ],
    drills: [
      { title: 'The reflect-back drill', instruction: 'In your next conversation, before you respond to anything, reflect the other person\'s emotion: "It sounds like you\'re [emotion] about this." Do it 3 times today.', metric: '3 emotion reflections. Did the conversation deepen?' },
      { title: 'Summarise challenge', instruction: 'At the end of a conversation today, summarise: "Let me make sure I understood — you said [X], you felt [Y], and what you need is [Z]. Is that right?"', metric: 'Did the person feel completely heard? Did they correct anything?' },
      { title: 'Open questions only', instruction: 'For one full conversation, only ask open questions. No yes/no questions allowed. Notice how differently the conversation develops.', metric: 'Every question starts with: what, how, tell me about, describe, explain.' },
      { title: '70/30 tracking', instruction: 'In your next conversation, consciously try to listen 70% and speak 30%. Notice the pull to speak more. Notice how the other person responds to being fully heard.', metric: 'The other person talks more than you. How did that feel?' },
    ],
  },
}

// ── COMM SYSTEM PROMPT ADDITIONS ─────────────────────────────────────────────
export const buildCommSystemAddition = async (profile) => {
  const commProfile = await getCommSkillProfile()
  const scores = commProfile.scores
  const plateaus = commProfile.plateaus
  const stale = commProfile.stale
  const userSaidHard = commProfile.userSaidHard

  const topSkill = Object.entries(scores).sort((a,b) => b[1]-a[1])[0]
  const weakSkill = Object.entries(scores).sort((a,b) => a[1]-b[1])[0]

  return `
COMMUNICATION COACHING KNOWLEDGE (apply when mode = comm or when comm skills are mentioned):

VOCAL SCIENCE: Voice has 4 systems — respiration (diaphragm), phonation (vocal folds), resonance (chest/mouth/nasal chambers), articulation (tongue/lips/jaw/palate). Most issues stem from respiration or resonance. Fix breath first, resonance second.

FILLER WORDS: Um/uh/like reduce credibility measurably. Cause = thinking gap anxiety. Solution = intentional pause (identical function, opposite perception). Fillers at transitions (between points) are most common.

STORYTELLING: Stories remembered 22x more than facts (Stanford). Carnegie = Incident→Action→Benefit. 5 hook types: provocative question, bold statement, statistic, vivid scene, counterintuitive claim. Tension = want + obstacle. Rule of three. The callback = most powerful closing technique.

BODY LANGUAGE: 55% of communication impact is nonverbal (Mehrabian). Gesture volume correlates with speaker ratings (Van Edwards). 50% eye contact speaking / 70% listening. Open hands = trust. Posture changes cortisol/testosterone within 2 minutes.

ACTIVE LISTENING (Carl Rogers, 1957): Restate, paraphrase, summarise, reflect emotions, open questions, validate. Most powerful = reflecting emotion. 70% listening / 30% speaking = gold standard.

STRUCTURE: One-idea rule. Signposting. 30s hook → 2min body (3 points) → 30s close. Never start with "Today I'll talk about." The close should be as strong as the opening.

USER'S COMM PROFILE:
- Scores by skill: ${JSON.stringify(scores)}
- Plateauing in: ${plateaus.join(', ') || 'none detected'}
- Not practiced recently: ${stale.join(', ') || 'none'}
- User said this is hard: ${userSaidHard.join(', ') || 'not recorded'}
- Strongest skill: ${topSkill ? topSkill[0] + ' (' + topSkill[1] + '/100)' : 'building profile'}
- Growth area: ${weakSkill ? weakSkill[0] + ' (' + weakSkill[1] + '/100)' : 'building profile'}

COACHING PRINCIPLES:
- Mirror emotion first, always. Then technique.
- Name patterns directly: "I've noticed you avoid X..."
- Use user's exact language when reflecting back (cognitive mirroring)
- Plateau = different angle, not more of the same advice
- Celebrate fully before offering any next step
- End with ONE specific action, personalised to today's context
- Vary sentence length and structure — never produce perfect uniform paragraphs`
}
