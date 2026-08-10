export interface CompanionMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CompanionRequest {
  message: string;
  history: CompanionMessage[];
}

export interface CompanionAnswer {
  content: string;
  source: 'cloudflare' | 'local';
  createdAt: string;
}

export interface ProactiveInsight extends CompanionAnswer {
  id: string;
}
