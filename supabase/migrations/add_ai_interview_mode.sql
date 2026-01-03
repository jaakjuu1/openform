-- Migration: Add AI Interview Mode support
-- This migration adds the form_mode enum and new columns to support AI interview mode

-- Create the form_mode enum type
DO $$ BEGIN
  CREATE TYPE form_mode AS ENUM ('standard', 'ai_interview');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Add mode column to forms table (default to 'standard' for existing forms)
ALTER TABLE forms
ADD COLUMN IF NOT EXISTS mode form_mode DEFAULT 'standard' NOT NULL;

-- Add ai_config column to forms table
ALTER TABLE forms
ADD COLUMN IF NOT EXISTS ai_config JSONB DEFAULT '{}'::jsonb;

-- Update comment for documentation
COMMENT ON COLUMN forms.mode IS 'Form display mode: standard (traditional) or ai_interview (conversational AI)';
COMMENT ON COLUMN forms.ai_config IS 'Configuration for AI interview mode (personality, system prompt, model)';
