'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Form, QuestionConfig, Json } from '@/lib/database.types'
import { getTheme, getThemeCSSVariables } from '@/lib/themes'
import { motion, AnimatePresence } from 'framer-motion'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Send, Loader2, Check, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { QuestionRenderer } from './question-renderer'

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
  const [isAIThinking, setIsAIThinking] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [userInput, setUserInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const currentQuestion = questions[currentQuestionIndex]
  const progress = questions.length > 0 ? ((currentQuestionIndex + 1) / questions.length) * 100 : 0

  // Scroll to bottom when new messages arrive
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Initialize with greeting
  useEffect(() => {
    if (messages.length === 0 && questions.length > 0) {
      setTimeout(() => {
        askNextQuestion()
      }, 500)
    }
  }, [])

  const askNextQuestion = async () => {
    if (currentQuestionIndex >= questions.length) {
      handleCompletion()
      return
    }

    setIsAIThinking(true)

    // Simulate AI thinking time
    await new Promise(resolve => setTimeout(resolve, 800))

    const question = questions[currentQuestionIndex]

    // Generate conversational question message
    const questionText = await generateQuestionMessage(question, currentQuestionIndex === 0)

    const aiMessage: Message = {
      id: `ai-${Date.now()}`,
      role: 'ai',
      content: questionText,
      timestamp: new Date(),
      questionId: question.id
    }

    setMessages(prev => [...prev, aiMessage])
    setIsAIThinking(false)

    // Focus input
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  const generateQuestionMessage = async (question: QuestionConfig, isFirst: boolean): Promise<string> => {
    let intro = ''

    if (isFirst) {
      intro = `Hi! Thanks for taking the time to fill out this form. I'm here to help guide you through the questions. Let's get started!\n\n`
    }

    let questionText = question.title

    if (question.description) {
      questionText += `\n\n${question.description}`
    }

    // Add helpful hints based on question type
    let hint = ''
    if (question.type === 'dropdown' && question.options) {
      hint = `\n\nYou can choose from: ${question.options.join(', ')}`
    } else if (question.type === 'checkboxes' && question.options) {
      hint = `\n\nYou can select multiple options from: ${question.options.join(', ')}`
    } else if (question.type === 'yes_no') {
      hint = `\n\nJust answer with yes or no.`
    } else if (question.type === 'rating') {
      hint = `\n\nPlease rate from ${question.minValue || 1} to ${question.maxValue || 5} stars.`
    } else if (question.type === 'opinion_scale') {
      hint = `\n\nPlease provide a rating from ${question.minValue || 1} to ${question.maxValue || 10}.`
    } else if (question.type === 'email') {
      hint = `\n\nPlease provide a valid email address.`
    } else if (question.type === 'phone') {
      hint = `\n\nPlease provide your phone number.`
    } else if (question.type === 'url') {
      hint = `\n\nPlease provide a valid URL.`
    }

    if (question.required) {
      hint += `\n\n(This field is required)`
    }

    return intro + questionText + hint
  }

  const handleSendMessage = async () => {
    if (!userInput.trim() || !currentQuestion || isProcessing) return

    setIsProcessing(true)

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

    // Process the answer
    await processUserAnswer(inputValue, currentQuestion)

    setIsProcessing(false)
  }

  const processUserAnswer = async (input: string, question: QuestionConfig) => {
    setIsAIThinking(true)

    // Simulate AI processing
    await new Promise(resolve => setTimeout(resolve, 600))

    // Parse and validate the answer based on question type
    let parsedAnswer: Json = input
    let isValid = true
    let errorMessage = ''

    try {
      switch (question.type) {
        case 'number':
          parsedAnswer = parseFloat(input)
          if (isNaN(parsedAnswer as number)) {
            isValid = false
            errorMessage = "I need a number for this question. Could you try again?"
          }
          break

        case 'rating':
          parsedAnswer = parseInt(input)
          const ratingMin = question.minValue || 1
          const ratingMax = question.maxValue || 5
          if (isNaN(parsedAnswer as number) || parsedAnswer < ratingMin || parsedAnswer > ratingMax) {
            isValid = false
            errorMessage = `Please provide a rating between ${ratingMin} and ${ratingMax}.`
          }
          break

        case 'opinion_scale':
          parsedAnswer = parseInt(input)
          const scaleMin = question.minValue || 1
          const scaleMax = question.maxValue || 10
          if (isNaN(parsedAnswer as number) || parsedAnswer < scaleMin || parsedAnswer > scaleMax) {
            isValid = false
            errorMessage = `Please provide a rating between ${scaleMin} and ${scaleMax}.`
          }
          break

        case 'email':
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
          if (!emailRegex.test(input)) {
            isValid = false
            errorMessage = "That doesn't look like a valid email address. Could you check and try again?"
          }
          break

        case 'url':
          try {
            new URL(input)
          } catch {
            isValid = false
            errorMessage = "That doesn't look like a valid URL. Could you check and try again?"
          }
          break

        case 'phone':
          const phoneRegex = /^[+]?[\d\s\-().]+$/
          if (!phoneRegex.test(input)) {
            isValid = false
            errorMessage = "That doesn't look like a valid phone number. Could you try again?"
          }
          break

        case 'yes_no':
          const normalizedInput = input.toLowerCase()
          if (normalizedInput.includes('yes') || normalizedInput === 'y') {
            parsedAnswer = 'yes'
          } else if (normalizedInput.includes('no') || normalizedInput === 'n') {
            parsedAnswer = 'no'
          } else {
            isValid = false
            errorMessage = "Please answer with yes or no."
          }
          break

        case 'dropdown':
          if (question.options) {
            const matchedOption = question.options.find(opt =>
              opt.toLowerCase() === input.toLowerCase()
            )
            if (matchedOption) {
              parsedAnswer = matchedOption
            } else {
              isValid = false
              errorMessage = `Please choose from: ${question.options.join(', ')}`
            }
          }
          break

        case 'checkboxes':
          if (question.options) {
            // Parse comma-separated values
            const selections = input.split(',').map(s => s.trim())
            const validSelections = selections.filter(sel =>
              question.options?.some(opt => opt.toLowerCase() === sel.toLowerCase())
            )
            if (validSelections.length > 0) {
              parsedAnswer = validSelections
            } else {
              isValid = false
              errorMessage = `Please choose from: ${question.options.join(', ')}. You can select multiple by separating them with commas.`
            }
          }
          break

        default:
          parsedAnswer = input
      }

      // Check required
      if (question.required && (!parsedAnswer || parsedAnswer === '')) {
        isValid = false
        errorMessage = "This field is required. Could you please provide an answer?"
      }

    } catch (error) {
      isValid = false
      errorMessage = "I had trouble understanding that. Could you try again?"
    }

    if (!isValid) {
      // Send error message
      const errorAiMessage: Message = {
        id: `ai-error-${Date.now()}`,
        role: 'ai',
        content: errorMessage,
        timestamp: new Date(),
        questionId: question.id
      }
      setMessages(prev => [...prev, errorAiMessage])
      setIsAIThinking(false)
      return
    }

    // Valid answer - store it
    setAnswers(prev => ({ ...prev, [question.id]: parsedAnswer }))

    // Send confirmation and move to next question
    const confirmationMessages = [
      "Got it, thank you!",
      "Perfect, thanks!",
      "Great, got it!",
      "Thank you!",
      "Awesome, thanks!",
      "Noted, thank you!"
    ]
    const confirmation = confirmationMessages[Math.floor(Math.random() * confirmationMessages.length)]

    const confirmationMessage: Message = {
      id: `ai-confirm-${Date.now()}`,
      role: 'ai',
      content: confirmation,
      timestamp: new Date()
    }

    setMessages(prev => [...prev, confirmationMessage])
    setIsAIThinking(false)

    // Move to next question
    setTimeout(() => {
      setCurrentQuestionIndex(prev => prev + 1)
      setTimeout(() => askNextQuestion(), 500)
    }, 800)
  }

  const handleCompletion = async () => {
    setIsAIThinking(true)
    await new Promise(resolve => setTimeout(resolve, 600))

    const completionMessage: Message = {
      id: `ai-complete-${Date.now()}`,
      role: 'ai',
      content: "That's all the questions! Let me submit your responses...",
      timestamp: new Date()
    }

    setMessages(prev => [...prev, completionMessage])
    setIsAIThinking(false)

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
              <span>AI Interview Mode</span>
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

          {/* AI Thinking indicator */}
          {isAIThinking && (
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
                disabled={isProcessing || isSubmitting || isAIThinking}
                className="flex-1 bg-[var(--background)] border-[var(--text)]/20 text-[var(--text)] placeholder:text-[var(--text)]/40"
              />
              <Button
                onClick={handleSendMessage}
                disabled={!userInput.trim() || isProcessing || isSubmitting || isAIThinking}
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
