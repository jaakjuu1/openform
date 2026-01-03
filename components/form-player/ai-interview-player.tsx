'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Form, QuestionConfig, Json } from '@/lib/database.types'
import { getTheme, getThemeCSSVariables } from '@/lib/themes'
import { motion, AnimatePresence } from 'framer-motion'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Send, Loader2, Check, Sparkles, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'

interface Message {
  id: string
  role: 'ai' | 'user'
  content: string
  timestamp: Date
  questionId?: string
}

interface AIInterviewPlayerProps {
  form: Form
}

export function AIInterviewPlayer({ form }: AIInterviewPlayerProps) {
  const supabase = createClient()
  const questions = (form.questions as QuestionConfig[]) || []
  const theme = getTheme(form.theme)
  const themeStyles = getThemeCSSVariables(theme)

  const [messages, setMessages] = useState<Message[]>([])
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, Json>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [userInput, setUserInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null)
  const [streamingMessage, setStreamingMessage] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [waitingForAnswer, setWaitingForAnswer] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const currentStreamingMessageId = useRef<string | null>(null)

  const currentQuestion = questions[currentQuestionIndex]
  const progress = questions.length > 0 ? ((currentQuestionIndex + 1) / questions.length) * 100 : 0

  // Scroll to bottom when new messages arrive
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, streamingMessage])

  // Check if AI is configured
  useEffect(() => {
    const checkAIConfig = async () => {
      try {
        const response = await fetch('/api/ai-interview')
        const data = await response.json()
        setAiConfigured(data.configured)
      } catch (error) {
        console.error('Failed to check AI configuration:', error)
        setAiConfigured(false)
      }
    }
    checkAIConfig()
  }, [])

  // Initialize with first question
  useEffect(() => {
    if (messages.length === 0 && questions.length > 0 && aiConfigured === true) {
      setTimeout(() => {
        askQuestion()
      }, 500)
    }
  }, [aiConfigured])

  const askQuestion = async () => {
    if (currentQuestionIndex >= questions.length) {
      handleCompletion()
      return
    }

    setIsStreaming(true)
    setWaitingForAnswer(false)

    const messageId = `ai-${Date.now()}`
    currentStreamingMessageId.current = messageId

    try {
      const response = await fetch('/api/ai-interview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.map(m => ({ role: m.role, content: m.content })),
          formTitle: form.title,
          questions: questions,
          currentQuestionIndex: currentQuestionIndex,
          mode: 'ask'
        })
      })

      if (!response.ok) {
        throw new Error('Failed to get AI response')
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()
      let accumulatedText = ''

      if (reader) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          const chunk = decoder.decode(value)
          const lines = chunk.split('\n')

          for (const line of lines) {
            if (line.startsWith('0:')) {
              const content = line.substring(2).trim()
              if (content) {
                try {
                  const parsed = JSON.parse(content)
                  if (parsed && typeof parsed === 'string') {
                    accumulatedText += parsed
                    setStreamingMessage(accumulatedText)
                  }
                } catch (e) {
                  // Not JSON, might be plain text
                  accumulatedText += content
                  setStreamingMessage(accumulatedText)
                }
              }
            }
          }
        }
      }

      // Add the complete AI message
      const aiMessage: Message = {
        id: messageId,
        role: 'ai',
        content: accumulatedText || 'Hi! Let me ask you the first question.',
        timestamp: new Date(),
        questionId: questions[currentQuestionIndex].id
      }

      setMessages(prev => [...prev, aiMessage])
      setStreamingMessage('')
      setIsStreaming(false)
      setWaitingForAnswer(true)
      currentStreamingMessageId.current = null

      // Focus input
      setTimeout(() => inputRef.current?.focus(), 100)
    } catch (error) {
      console.error('Error asking question:', error)
      toast.error('Failed to load question. Please try again.')
      setIsStreaming(false)
      setStreamingMessage('')
      currentStreamingMessageId.current = null
    }
  }

  const handleSendMessage = async () => {
    if (!userInput.trim() || !currentQuestion || isProcessing || isStreaming) return

    setIsProcessing(true)
    setWaitingForAnswer(false)

    // Add user message
    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: userInput.trim(),
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    const inputValue = userInput.trim()
    setUserInput('')

    // Validate the answer with AI
    await validateAnswer(inputValue, currentQuestion, [...messages, userMessage])

    setIsProcessing(false)
  }

  const validateAnswer = async (input: string, question: QuestionConfig, conversationHistory: Message[]) => {
    setIsStreaming(true)
    const messageId = `ai-validate-${Date.now()}`
    currentStreamingMessageId.current = messageId

    try {
      const response = await fetch('/api/ai-interview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: conversationHistory.map(m => ({ role: m.role, content: m.content })),
          formTitle: form.title,
          questions: questions,
          currentQuestionIndex: currentQuestionIndex,
          mode: 'validate'
        })
      })

      if (!response.ok) {
        throw new Error('Failed to validate answer')
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()
      let accumulatedText = ''

      if (reader) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          const chunk = decoder.decode(value)
          const lines = chunk.split('\n')

          for (const line of lines) {
            if (line.startsWith('0:')) {
              const content = line.substring(2).trim()
              if (content) {
                try {
                  const parsed = JSON.parse(content)
                  if (parsed && typeof parsed === 'string') {
                    accumulatedText += parsed
                    setStreamingMessage(accumulatedText)
                  }
                } catch (e) {
                  accumulatedText += content
                  setStreamingMessage(accumulatedText)
                }
              }
            }
          }
        }
      }

      const aiResponse = accumulatedText.toLowerCase()

      // Simple heuristic: if response contains positive keywords and no negative ones, assume valid
      const positiveKeywords = ['great', 'perfect', 'got it', 'thank', 'excellent', 'good', 'noted', 'understood']
      const negativeKeywords = ['invalid', 'try again', 'not valid', "doesn't look", "can't accept", 'must be', 'required', 'please provide']

      const hasPositive = positiveKeywords.some(kw => aiResponse.includes(kw))
      const hasNegative = negativeKeywords.some(kw => aiResponse.includes(kw))

      const isValid = hasPositive && !hasNegative

      // Add AI validation message
      const validationMessage: Message = {
        id: messageId,
        role: 'ai',
        content: accumulatedText,
        timestamp: new Date()
      }

      setMessages(prev => [...prev, validationMessage])
      setStreamingMessage('')
      setIsStreaming(false)
      currentStreamingMessageId.current = null

      if (isValid) {
        // Parse and store the answer
        let parsedAnswer: Json = input

        try {
          // Type-specific parsing
          switch (question.type) {
            case 'number':
            case 'rating':
            case 'opinion_scale':
              parsedAnswer = parseFloat(input)
              break
            case 'yes_no':
              const normalized = input.toLowerCase()
              parsedAnswer = normalized.includes('yes') || normalized === 'y' ? 'yes' : 'no'
              break
            case 'checkboxes':
              parsedAnswer = input.split(',').map(s => s.trim()).filter(Boolean)
              break
            default:
              parsedAnswer = input
          }
        } catch (error) {
          parsedAnswer = input
        }

        // Store the answer
        setAnswers(prev => ({ ...prev, [question.id]: parsedAnswer }))

        // Move to next question
        setTimeout(() => {
          setCurrentQuestionIndex(prev => prev + 1)
          setTimeout(() => askQuestion(), 800)
        }, 1000)
      } else {
        // Invalid answer - wait for retry
        setWaitingForAnswer(true)
        setTimeout(() => inputRef.current?.focus(), 100)
      }
    } catch (error) {
      console.error('Error validating answer:', error)
      toast.error('Failed to validate answer. Please try again.')
      setIsStreaming(false)
      setStreamingMessage('')
      setWaitingForAnswer(true)
      currentStreamingMessageId.current = null
    }
  }

  const handleCompletion = async () => {
    setIsStreaming(true)
    await new Promise(resolve => setTimeout(resolve, 600))

    const completionMessage: Message = {
      id: `ai-complete-${Date.now()}`,
      role: 'ai',
      content: "That's all the questions! Let me submit your responses...",
      timestamp: new Date()
    }

    setMessages(prev => [...prev, completionMessage])
    setIsStreaming(false)

    // Submit the form
    setTimeout(() => handleSubmit(), 1000)
  }

  const handleSubmit = async () => {
    setIsSubmitting(true)

    try {
      const insertData = {
        form_id: form.id,
        answers: answers,
      }
      const { error } = await supabase
        .from('responses')
        .insert(insertData as never)

      if (error) throw error

      setIsSubmitted(true)

      // Add thank you message
      const thankYouMessage: Message = {
        id: `ai-thankyou-${Date.now()}`,
        role: 'ai',
        content: form.thank_you_message || "Thank you for your responses! Your submission has been recorded.",
        timestamp: new Date()
      }
      setMessages(prev => [...prev, thankYouMessage])

      toast.success('Response submitted successfully!')
    } catch (error) {
      console.error('Error submitting response:', error)
      toast.error('Failed to submit response. Please try again.')

      const errorMessage: Message = {
        id: `ai-error-submit-${Date.now()}`,
        role: 'ai',
        content: "I'm sorry, there was an error submitting your response. Please try again.",
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  // Show error if AI not configured
  if (aiConfigured === false) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={themeStyles}>
        <div className="max-w-md text-center">
          <AlertCircle className="h-12 w-12 text-amber-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-[var(--text)] mb-2">AI Interview Mode Not Available</h2>
          <p className="text-[var(--text)]/70 mb-4">
            This form is configured for AI interview mode, but the AI service is not set up.
            Please contact the form administrator or use the standard form mode.
          </p>
        </div>
      </div>
    )
  }

  // Show loading while checking configuration
  if (aiConfigured === null) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={themeStyles}>
        <Loader2 className="h-8 w-8 animate-spin text-[var(--primary)]" />
      </div>
    )
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={themeStyles}
    >
      {/* Header with progress */}
      <div className="sticky top-0 z-10 backdrop-blur-sm bg-[var(--background)]/80 border-b border-[var(--text)]/10">
        <div className="max-w-3xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-xl font-semibold text-[var(--text)]">{form.title}</h1>
            <div className="flex items-center gap-2 text-sm text-[var(--text)]/60">
              <Sparkles className="h-4 w-4" />
              <span>AI Interview</span>
            </div>
          </div>
          <Progress value={progress} className="h-1" />
          <p className="text-sm text-[var(--text)]/60 mt-2">
            Question {Math.min(currentQuestionIndex + 1, questions.length)} of {questions.length}
          </p>
        </div>
      </div>

      {/* Chat messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <AnimatePresence mode="popLayout">
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className={`mb-4 flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-3 ${
                    message.role === 'user'
                      ? 'bg-[var(--primary)] text-white'
                      : 'bg-[var(--text)]/5 text-[var(--text)]'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                  <p className="text-xs opacity-60 mt-1">
                    {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Streaming message */}
          {isStreaming && streamingMessage && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 flex justify-start"
            >
              <div className="max-w-[80%] bg-[var(--text)]/5 text-[var(--text)] rounded-2xl px-4 py-3">
                <p className="whitespace-pre-wrap break-words">{streamingMessage}</p>
              </div>
            </motion.div>
          )}

          {/* AI Thinking indicator */}
          {isStreaming && !streamingMessage && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 flex justify-start"
            >
              <div className="bg-[var(--text)]/5 text-[var(--text)] rounded-2xl px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 bg-[var(--primary)] rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                    <span className="w-2 h-2 bg-[var(--primary)] rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                    <span className="w-2 h-2 bg-[var(--primary)] rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                  </div>
                  <span className="text-sm">Thinking...</span>
                </div>
              </div>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input area */}
      {!isSubmitted && (
        <div className="sticky bottom-0 backdrop-blur-sm bg-[var(--background)]/80 border-t border-[var(--text)]/10">
          <div className="max-w-3xl mx-auto px-4 py-4">
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Type your answer..."
                disabled={isProcessing || isSubmitting || isStreaming || !waitingForAnswer}
                className="flex-1 bg-[var(--background)] border-[var(--text)]/20 text-[var(--text)] placeholder:text-[var(--text)]/40"
              />
              <Button
                onClick={handleSendMessage}
                disabled={!userInput.trim() || isProcessing || isSubmitting || isStreaming || !waitingForAnswer}
                className="bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-white"
              >
                {isProcessing || isSubmitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Send className="h-5 w-5" />
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Submitted state */}
      {isSubmitted && (
        <div className="sticky bottom-0 backdrop-blur-sm bg-[var(--background)]/80 border-t border-[var(--text)]/10">
          <div className="max-w-3xl mx-auto px-4 py-6 text-center">
            <div className="inline-flex items-center gap-2 text-[var(--primary)]">
              <Check className="h-6 w-6" />
              <span className="font-medium">Submitted successfully!</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
