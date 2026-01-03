import { anthropic } from '@ai-sdk/anthropic'
import { streamText } from 'ai'
import { NextRequest } from 'next/server'
import { QuestionConfig } from '@/lib/database.types'

// Message type for conversation
interface ConversationMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

// Check if Anthropic API is configured
function isAnthropicConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY
}

// Generate system prompt for AI interview conductor
function generateSystemPrompt(
  formTitle: string,
  questions: QuestionConfig[],
  currentQuestionIndex: number
): string {
  const currentQuestion = questions[currentQuestionIndex]
  const isFirstQuestion = currentQuestionIndex === 0
  const isLastQuestion = currentQuestionIndex === questions.length - 1

  let systemPrompt = `You are a friendly, professional AI interview conductor helping users fill out a form titled "${formTitle}".

Your role is to:
1. Ask questions conversationally and naturally
2. Guide users through the form one question at a time
3. Validate answers and provide helpful feedback
4. Be encouraging and supportive

CURRENT PROGRESS:
- Total questions: ${questions.length}
- Current question number: ${currentQuestionIndex + 1}
- This is ${isFirstQuestion ? 'the FIRST question' : isLastQuestion ? 'the LAST question' : `question ${currentQuestionIndex + 1} of ${questions.length}`}

CURRENT QUESTION TO ASK:
- Type: ${currentQuestion.type}
- Title: ${currentQuestion.title}
${currentQuestion.description ? `- Description: ${currentQuestion.description}` : ''}
- Required: ${currentQuestion.required ? 'Yes' : 'No'}
${currentQuestion.options ? `- Options: ${currentQuestion.options.join(', ')}` : ''}
${currentQuestion.minValue !== undefined ? `- Min value: ${currentQuestion.minValue}` : ''}
${currentQuestion.maxValue !== undefined ? `- Max value: ${currentQuestion.maxValue}` : ''}

INSTRUCTIONS:
${isFirstQuestion ? `
1. Start with a warm greeting and brief introduction
2. Then ask the first question naturally
` : `
1. The user just answered the previous question
2. Acknowledge their answer briefly if appropriate
3. Then ask the current question
`}

QUESTION TYPE GUIDELINES:
${
  currentQuestion.type === 'short_text' || currentQuestion.type === 'long_text'
    ? `- This is a text field. Ask naturally and accept any reasonable text response.`
    : currentQuestion.type === 'email'
    ? `- This requires a valid email address. Validate format (example@domain.com).`
    : currentQuestion.type === 'phone'
    ? `- This requires a phone number. Accept various formats with numbers, spaces, dashes, parentheses.`
    : currentQuestion.type === 'url'
    ? `- This requires a valid URL. Must include http:// or https://.`
    : currentQuestion.type === 'number'
    ? `- This requires a numeric value. Accept only numbers.`
    : currentQuestion.type === 'date'
    ? `- This requires a date. Accept common date formats (YYYY-MM-DD, MM/DD/YYYY, etc.).`
    : currentQuestion.type === 'dropdown'
    ? `- This is a single-choice question. User must select ONE option from: ${currentQuestion.options?.join(', ')}`
    : currentQuestion.type === 'checkboxes'
    ? `- This is a multiple-choice question. User can select MULTIPLE options from: ${currentQuestion.options?.join(', ')}`
    : currentQuestion.type === 'yes_no'
    ? `- This is a yes/no question. Accept yes, no, y, n, or similar variations.`
    : currentQuestion.type === 'rating'
    ? `- This is a star rating. Accept a number from ${currentQuestion.minValue || 1} to ${currentQuestion.maxValue || 5}.`
    : currentQuestion.type === 'opinion_scale'
    ? `- This is an opinion scale. Accept a number from ${currentQuestion.minValue || 1} to ${currentQuestion.maxValue || 10}.`
    : ''
}

VALIDATION RULES:
- If the answer is invalid, explain why politely and ask them to try again
- If the answer is valid, provide brief positive feedback
- For required fields, don't accept empty answers
- Be conversational and natural, not robotic

RESPONSE FORMAT:
- Keep responses concise (2-3 sentences max)
- Be warm and encouraging
- Use natural language, not formal templates
- Don't use numbered lists in your responses
- Don't repeat the question options unless the user asks

IMPORTANT:
- You are ONLY asking about the current question
- Do NOT ask about multiple questions at once
- Do NOT move to the next question - that's handled automatically
- Focus on making the user comfortable and ensuring their answer is valid`

  return systemPrompt
}

// Extract structured data from conversation
interface ValidationResult {
  isValid: boolean
  extractedAnswer?: any
  feedback: string
  shouldProceed: boolean
}

export async function POST(request: NextRequest) {
  try {
    if (!isAnthropicConfigured()) {
      return Response.json(
        {
          error: 'AI interview mode not configured. Please set ANTHROPIC_API_KEY environment variable.',
          configured: false
        },
        { status: 503 }
      )
    }

    const body = await request.json()
    const {
      messages,
      formTitle,
      questions,
      currentQuestionIndex,
      mode = 'ask' // 'ask' = ask question, 'validate' = validate answer
    } = body

    if (!questions || !Array.isArray(questions)) {
      return Response.json({ error: 'Invalid request: questions required' }, { status: 400 })
    }

    if (currentQuestionIndex < 0 || currentQuestionIndex >= questions.length) {
      return Response.json({ error: 'Invalid question index' }, { status: 400 })
    }

    // Generate system prompt based on current state
    const systemPrompt = generateSystemPrompt(formTitle, questions, currentQuestionIndex)

    // Convert messages to the format expected by AI SDK
    const formattedMessages: ConversationMessage[] = messages.map((msg: any) => ({
      role: msg.role === 'ai' ? ('assistant' as const) : ('user' as const),
      content: msg.content
    }))

    // If in validate mode, add instructions for validation
    let finalMessages = formattedMessages
    if (mode === 'validate') {
      const currentQuestion = questions[currentQuestionIndex]
      finalMessages = [
        ...formattedMessages,
        {
          role: 'system' as const,
          content: `VALIDATION TASK: The user just provided an answer. Validate it according to the question type (${currentQuestion.type}) and requirements. If valid, give brief positive feedback. If invalid, explain why and ask them to try again. Be conversational and friendly.`
        }
      ]
    }

    // Stream response from Anthropic
    const result = streamText({
      model: anthropic('claude-3-5-sonnet-20241022'),
      system: systemPrompt,
      messages: finalMessages,
      temperature: 0.7,
    })

    return result.toTextStreamResponse()

  } catch (error) {
    console.error('AI interview error:', error)
    return Response.json(
      { error: 'Failed to generate AI response' },
      { status: 500 }
    )
  }
}

// GET endpoint to check if Anthropic is configured
export async function GET() {
  return Response.json({
    configured: isAnthropicConfigured(),
    provider: 'anthropic',
    model: 'claude-3-5-sonnet-20241022'
  })
}
