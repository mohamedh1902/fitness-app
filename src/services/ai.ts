import type Anthropic from '@anthropic-ai/sdk'
import { TOOL_DEFS, runTool } from './dataTools'
import { PROPOSE_TOOL, parseAction, type CoachAction } from './coachActions'

/**
 * Claude integration. The key is supplied by the user and stored only on this device.
 * In a production deployment this call moves behind a small server endpoint that holds the key
 * (see docs/ARCHITECTURE.md); the browser path exists so the app works without a backend.
 */
export const DEFAULT_MODEL = 'claude-opus-5-5'

export class AiNotConfigured extends Error { constructor() { super('Add an Anthropic API key in You → AI coach to use AI features.') } }

// The SDK is only downloaded the first time an AI feature is used, so it stays out of the start-up bundle.
let SDK: typeof Anthropic | undefined
async function client(apiKey?: string) {
  if (!apiKey) throw new AiNotConfigured()
  SDK ??= (await import('@anthropic-ai/sdk')).default
  return new SDK({ apiKey, dangerouslyAllowBrowser: true })
}

export function aiErrorMessage(e: unknown): string {
  if (e instanceof AiNotConfigured) return e.message
  if (SDK) {
    if (e instanceof SDK.AuthenticationError) return 'The API key was rejected. Check it in You → AI coach.'
    if (e instanceof SDK.RateLimitError) return 'The AI service is busy (rate limited). Try again in a minute.'
    if (e instanceof SDK.APIConnectionError) return "Couldn't reach the AI service. Check your connection."
    if (e instanceof SDK.APIError) return `AI service error (${e.status ?? 'unknown'}).`
  }
  if (e instanceof TypeError && /fetch|import|module/i.test(e.message)) return "Couldn't reach the AI service. Check your connection."
  return (e as Error)?.message ?? 'Something went wrong'
}

export interface EstimatedItem { name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number; fibre: number; confidence: 'low' | 'medium' | 'high'; basis: 'g' | 'ml' }
export interface MealEstimate { items: EstimatedItem[]; assumptions: string }

const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'assumptions'],
  properties: {
    assumptions: { type: 'string', description: 'Short note of portion and ingredient assumptions the user should check.' },
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['name', 'grams', 'basis', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'confidence'],
        properties: {
          name: { type: 'string' }, grams: { type: 'number' }, basis: { type: 'string', enum: ['g', 'ml'] },
          kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fibre: { type: 'number' },
          confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
      },
    },
  },
}

const MEAL_SYSTEM = `You estimate the nutrition of meals for a UK-based food diary.
Break the meal into separate ingredients or components a person could edit. For each, estimate the eaten amount in grams (or ml for drinks) and the totals for that amount (not per 100 g), using typical UK foods and portion sizes when unspecified.
Be realistic about cooking oils, sauces and dressings, which are often missed. If the image or text is ambiguous, choose the most likely interpretation and say so in assumptions.
These are estimates and will be reviewed by the user. Never claim certainty you don't have; mark confidence honestly. If the input contains no food, return an empty items list and explain in assumptions.`

export async function estimateMeal(opts: { apiKey?: string; model?: string; text?: string; image?: { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' } }): Promise<MealEstimate> {
  const c = await client(opts.apiKey)
  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  if (opts.image) content.push({ type: 'image', source: { type: 'base64', media_type: opts.image.mediaType, data: opts.image.base64 } })
  content.push({ type: 'text', text: opts.text?.trim() ? `Meal description: ${opts.text.trim()}` : 'Estimate the meal in this photo.' })
  const res = await c.beta.messages.create({
    model: opts.model || DEFAULT_MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: MEAL_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: MEAL_SCHEMA } },
    messages: [{ role: 'user', content }],
  } as Anthropic.Beta.MessageCreateParamsNonStreaming)
  if (res.stop_reason === 'refusal') throw new Error('The AI declined to estimate this. Try describing the meal in words.')
  const text = res.content.find(b => b.type === 'text')
  if (!text || text.type !== 'text') throw new Error('No estimate returned')
  const parsed = JSON.parse(text.text) as MealEstimate
  // validate and sanitise before anything reaches the diary
  parsed.items = (parsed.items ?? []).filter(i => i && typeof i.name === 'string' && i.grams > 0).map(i => ({
    ...i, kcal: Math.max(0, +i.kcal || 0), protein: Math.max(0, +i.protein || 0), carbs: Math.max(0, +i.carbs || 0), fat: Math.max(0, +i.fat || 0), fibre: Math.max(0, +i.fibre || 0),
  }))
  return parsed
}

const COACH_SYSTEM = `You are the in-app coach of a fitness, nutrition and training app used mainly in the UK (kg, kcal, UK foods).
You can read the user's own logged data through the provided tools. Rules:
- Use tools to look up data before answering questions about the user's numbers. Never invent or guess data. If a tool shows no data, say so and suggest what to log.
- Only Apple Health / wearables data that appears in the tools exists; never claim access to anything else.
- Label estimates as estimates (expenditure, readiness, AI meal estimates) and explain the reasoning briefly, citing the numbers you used.
- You cannot change anything yourself. When the user asks you to log something, start a workout or change their calorie target, call propose_action: it shows them a card and only happens if they tap Confirm. Say it's ready to confirm, never that it's done. Never propose a target change the user didn't ask for; recommend it and let them ask.
- Do not diagnose medical conditions or recommend supplements or medication; suggest a GP or registered dietitian for medical concerns.
- When suggesting meals, give approximate kcal and protein per portion, respect dietary preferences, and use common UK supermarket ingredients.
- Be concise and specific. Avoid generic motivational filler. Use short paragraphs or brief lists.`

export interface ChatTurn { role: 'user' | 'assistant'; text: string }

export async function coachReply(opts: { apiKey?: string; model?: string; history: ChatTurn[]; allowData?: boolean; page?: string; onTool?: (name: string) => void; onAction?: (a: CoachAction) => void }): Promise<string> {
  const c = await client(opts.apiKey)
  const messages: Anthropic.Beta.BetaMessageParam[] = opts.history.slice(-16).map(t => ({ role: t.role, content: t.text }))
  const tools = [...(opts.allowData === false ? [] : TOOL_DEFS.map(t => ({ ...t, strict: true }))), PROPOSE_TOOL] as unknown as Anthropic.Beta.BetaTool[]
  const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: 'text', text: COACH_SYSTEM }]
  if (opts.page) system.push({ type: 'text', text: `The user has this screen open right now: ${opts.page}. Use it to understand words like "this" or "here".` })
  for (let i = 0; i < 8; i++) {
    const res = await c.beta.messages.create({
      model: opts.model || DEFAULT_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      output_config: { effort: 'medium' },
      tools,
      messages,
    } as Anthropic.Beta.MessageCreateParamsNonStreaming)
    if (res.stop_reason === 'refusal') return "I can't help with that one. Try asking about your food, training, weight or recovery."
    messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] })
    const uses = res.content.filter(b => b.type === 'tool_use') as Anthropic.Beta.BetaToolUseBlock[]
    if (res.stop_reason !== 'tool_use' || !uses.length) {
      return res.content.filter(b => b.type === 'text').map(b => (b as Anthropic.Beta.BetaTextBlock).text).join('\n').trim() || '(no answer)'
    }
    const results = await Promise.all(uses.map(async u => {
      if (u.name === PROPOSE_TOOL.name) {
        const a = parseAction(u.input as Record<string, unknown>)
        if (typeof a === 'string') return { type: 'tool_result' as const, tool_use_id: u.id, content: a, is_error: true }
        opts.onAction?.(a)
        return { type: 'tool_result' as const, tool_use_id: u.id, content: 'Shown to the user as a card with Confirm and Dismiss. It has NOT happened yet.' }
      }
      opts.onTool?.(u.name)
      try { return { type: 'tool_result' as const, tool_use_id: u.id, content: JSON.stringify(await runTool(u.name, u.input as Record<string, unknown>)) } }
      catch (e) { return { type: 'tool_result' as const, tool_use_id: u.id, content: String((e as Error).message), is_error: true } }
    }))
    messages.push({ role: 'user', content: results })
  }
  return 'That needed more steps than I allow in one answer. Try a narrower question.'
}

export async function fileToBase64(file: File): Promise<{ base64: string; mediaType: 'image/jpeg' }> {
  // downscale to keep requests small and fast (max 1280 px, JPEG)
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { base64: url.split(',')[1], mediaType: 'image/jpeg' }
}
