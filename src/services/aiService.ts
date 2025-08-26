import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { ContentType, AIProvider } from '@prisma/client';
import { AppError } from '@/middleware/errorHandler';
import { loggerHelpers } from '@/utils/logger';
import { cache } from '@/config/redis';

// AI service configuration
interface AIConfig {
  provider: AIProvider;
  model: string;
  maxTokens: number;
  temperature: number;
}

// Content generation request
interface GenerationRequest {
  prompt: string;
  contentType: ContentType;
  brandVoice?: {
    tone: string;
    style: string;
    targetAudience?: string;
    keywords?: string[];
    guidelines?: string;
  };
  config?: Partial<AIConfig>;
}

// Content generation response
interface GenerationResponse {
  content: string;
  tokensUsed: number;
  model: string;
  provider: AIProvider;
  metadata: {
    wordCount: number;
    characterCount: number;
    estimatedReadingTime: number;
    contentScore?: number;
  };
}

// Initialize AI clients
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Default configurations for different content types
const DEFAULT_CONFIGS: Record<ContentType, AIConfig> = {
  [ContentType.BLOG_POST]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-4-turbo-preview',
    maxTokens: 2000,
    temperature: 0.7,
  },
  [ContentType.SOCIAL_MEDIA_POST]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-3.5-turbo',
    maxTokens: 280,
    temperature: 0.8,
  },
  [ContentType.EMAIL_SUBJECT]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-3.5-turbo',
    maxTokens: 100,
    temperature: 0.6,
  },
  [ContentType.EMAIL_BODY]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-4-turbo-preview',
    maxTokens: 1000,
    temperature: 0.7,
  },
  [ContentType.PRODUCT_DESCRIPTION]: {
    provider: AIProvider.ANTHROPIC,
    model: 'claude-3-sonnet-20240229',
    maxTokens: 500,
    temperature: 0.6,
  },
  [ContentType.AD_COPY]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-4-turbo-preview',
    maxTokens: 300,
    temperature: 0.8,
  },
  [ContentType.PRESS_RELEASE]: {
    provider: AIProvider.ANTHROPIC,
    model: 'claude-3-opus-20240229',
    maxTokens: 1500,
    temperature: 0.5,
  },
  [ContentType.LANDING_PAGE_COPY]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-4-turbo-preview',
    maxTokens: 1200,
    temperature: 0.7,
  },
  [ContentType.VIDEO_SCRIPT]: {
    provider: AIProvider.ANTHROPIC,
    model: 'claude-3-sonnet-20240229',
    maxTokens: 1000,
    temperature: 0.7,
  },
  [ContentType.PODCAST_DESCRIPTION]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-3.5-turbo',
    maxTokens: 400,
    temperature: 0.6,
  },
  [ContentType.CUSTOM]: {
    provider: AIProvider.OPENAI,
    model: 'gpt-4-turbo-preview',
    maxTokens: 1000,
    temperature: 0.7,
  },
};

// Content type specific prompts
const CONTENT_PROMPTS: Record<ContentType, string> = {
  [ContentType.BLOG_POST]: 'Write a comprehensive and engaging blog post about the following topic. Include an attention-grabbing headline, introduction, main body with subheadings, and a compelling conclusion.',
  [ContentType.SOCIAL_MEDIA_POST]: 'Create an engaging social media post that captures attention and encourages interaction. Keep it concise and include relevant hashtags.',
  [ContentType.EMAIL_SUBJECT]: 'Write a compelling email subject line that increases open rates and clearly communicates the email\'s value proposition.',
  [ContentType.EMAIL_BODY]: 'Write a professional and engaging email that achieves the specified goal. Include a clear call-to-action and maintain an appropriate tone.',
  [ContentType.PRODUCT_DESCRIPTION]: 'Write a persuasive product description that highlights key features, benefits, and addresses potential customer concerns.',
  [ContentType.AD_COPY]: 'Create compelling advertising copy that grabs attention, communicates value, and drives action. Focus on benefits over features.',
  [ContentType.PRESS_RELEASE]: 'Write a professional press release following standard format with headline, dateline, lead paragraph, body, and boilerplate.',
  [ContentType.LANDING_PAGE_COPY]: 'Create persuasive landing page copy with a strong headline, clear value proposition, benefits, social proof, and compelling call-to-action.',
  [ContentType.VIDEO_SCRIPT]: 'Write an engaging video script with clear structure, natural dialogue, and visual cues. Include timing and scene descriptions.',
  [ContentType.PODCAST_DESCRIPTION]: 'Write an engaging podcast episode description that summarizes key topics and entices listeners to tune in.',
  [ContentType.CUSTOM]: 'Generate content based on the specific requirements provided in the prompt.',
};

class AIService {
  // Generate content using AI
  async generateContent(request: GenerationRequest): Promise<GenerationResponse> {
    const startTime = Date.now();
    
    try {
      // Get configuration
      const config = {
        ...DEFAULT_CONFIGS[request.contentType],
        ...request.config,
      };

      // Build the prompt
      const systemPrompt = this.buildSystemPrompt(request.contentType, request.brandVoice);
      const userPrompt = this.buildUserPrompt(request.contentType, request.prompt);

      // Generate content based on provider
      let response: GenerationResponse;
      if (config.provider === AIProvider.OPENAI) {
        response = await this.generateWithOpenAI(systemPrompt, userPrompt, config);
      } else {
        response = await this.generateWithAnthropic(systemPrompt, userPrompt, config);
      }

      // Calculate metadata
      response.metadata = this.calculateMetadata(response.content);

      // Log the AI call
      const duration = Date.now() - startTime;
      loggerHelpers.logAICall(
        config.provider,
        config.model,
        response.tokensUsed,
        duration
      );

      return response;
    } catch (error) {
      const duration = Date.now() - startTime;
      loggerHelpers.logAICall(
        request.config?.provider || DEFAULT_CONFIGS[request.contentType].provider,
        request.config?.model || DEFAULT_CONFIGS[request.contentType].model,
        0,
        duration,
        error
      );
      throw error;
    }
  }

  // Generate content with OpenAI
  private async generateWithOpenAI(
    systemPrompt: string,
    userPrompt: string,
    config: AIConfig
  ): Promise<GenerationResponse> {
    try {
      const completion = await openai.chat.completions.create({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: config.maxTokens,
        temperature: config.temperature,
        top_p: 1,
        frequency_penalty: 0,
        presence_penalty: 0,
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new AppError('No content generated from OpenAI', 500);
      }

      return {
        content: content.trim(),
        tokensUsed: completion.usage?.total_tokens || 0,
        model: config.model,
        provider: AIProvider.OPENAI,
        metadata: {} as any, // Will be calculated later
      };
    } catch (error: any) {
      if (error.status === 429) {
        throw new AppError('AI service rate limit exceeded. Please try again later.', 429);
      }
      if (error.status === 401) {
        throw new AppError('AI service authentication failed', 500);
      }
      throw new AppError(`OpenAI API error: ${error.message}`, 500);
    }
  }

  // Generate content with Anthropic
  private async generateWithAnthropic(
    systemPrompt: string,
    userPrompt: string,
    config: AIConfig
  ): Promise<GenerationResponse> {
    try {
      const message = await anthropic.messages.create({
        model: config.model,
        max_tokens: config.maxTokens,
        temperature: config.temperature,
        system: systemPrompt,
        messages: [
          { role: 'user', content: userPrompt },
        ],
      });

      const content = message.content[0];
      if (!content || content.type !== 'text') {
        throw new AppError('Unexpected response format from Anthropic', 500);
      }

      return {
        content: (content as any).text.trim(),
        tokensUsed: message.usage.input_tokens + message.usage.output_tokens,
        model: config.model,
        provider: AIProvider.ANTHROPIC,
        metadata: {} as any, // Will be calculated later
      };
    } catch (error: any) {
      if (error.status === 429) {
        throw new AppError('AI service rate limit exceeded. Please try again later.', 429);
      }
      if (error.status === 401) {
        throw new AppError('AI service authentication failed', 500);
      }
      throw new AppError(`Anthropic API error: ${error.message}`, 500);
    }
  }

  // Build system prompt with brand voice
  private buildSystemPrompt(contentType: ContentType, brandVoice?: GenerationRequest['brandVoice']): string {
    let prompt = `You are an expert content creator specializing in ${contentType.toLowerCase().replace('_', ' ')}. `;
    prompt += CONTENT_PROMPTS[contentType];

    if (brandVoice) {
      prompt += '\n\nBrand Voice Guidelines:\n';
      prompt += `- Tone: ${brandVoice.tone}\n`;
      prompt += `- Style: ${brandVoice.style}\n`;
      
      if (brandVoice.targetAudience) {
        prompt += `- Target Audience: ${brandVoice.targetAudience}\n`;
      }
      
      if (brandVoice.keywords && brandVoice.keywords.length > 0) {
        prompt += `- Key Terms to Include: ${brandVoice.keywords.join(', ')}\n`;
      }
      
      if (brandVoice.guidelines) {
        prompt += `- Additional Guidelines: ${brandVoice.guidelines}\n`;
      }
    }

    prompt += '\n\nEnsure the content is original, engaging, and optimized for its intended purpose.';
    return prompt;
  }

  // Build user prompt
  private buildUserPrompt(contentType: ContentType, userInput: string): string {
    return `Create ${contentType.toLowerCase().replace('_', ' ')} for: ${userInput}`;
  }

  // Calculate content metadata
  private calculateMetadata(content: string) {
    const wordCount = content.split(/\s+/).length;
    const characterCount = content.length;
    const estimatedReadingTime = Math.ceil(wordCount / 200); // 200 WPM average

    return {
      wordCount,
      characterCount,
      estimatedReadingTime,
    };
  }

  // Get available models for a provider
  getAvailableModels(provider: AIProvider): string[] {
    if (provider === AIProvider.OPENAI) {
      return ['gpt-4-turbo-preview', 'gpt-4', 'gpt-3.5-turbo', 'gpt-3.5-turbo-16k'];
    } else {
      return ['claude-3-opus-20240229', 'claude-3-sonnet-20240229', 'claude-3-haiku-20240307'];
    }
  }

  // Validate AI configuration
  validateConfig(config: Partial<AIConfig>): boolean {
    if (config.provider && !Object.values(AIProvider).includes(config.provider)) {
      return false;
    }
    
    if (config.model && config.provider) {
      const availableModels = this.getAvailableModels(config.provider);
      if (!availableModels.includes(config.model)) {
        return false;
      }
    }
    
    if (config.maxTokens && (config.maxTokens < 1 || config.maxTokens > 4000)) {
      return false;
    }
    
    if (config.temperature && (config.temperature < 0 || config.temperature > 2)) {
      return false;
    }
    
    return true;
  }
}

// Export singleton instance
export const aiService = new AIService();
export default aiService;