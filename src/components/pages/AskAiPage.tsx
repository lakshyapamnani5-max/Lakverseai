import React, { useState } from 'react';
import { Loader2, MessageSquareText, Send } from 'lucide-react';
import type { AskAiMessage, InstitutionDataset } from '../../types/domain';
import { askAiService } from '../../services/platformServices';
import { PageHeader, SectionCard } from '../ui/SharedUI';

const SUGGESTED_PROMPTS = [
  'Which subject has the lowest average score?',
  'Which questions were most frequently answered incorrectly?',
  'Show students who need additional attention',
  'Compare two examinations',
  'Summarise class performance',
];

export function AskAiPage({ dataset }: { dataset: InstitutionDataset }) {
  const [messages, setMessages] = useState<AskAiMessage[]>([
    {
      id: 'msg-welcome',
      role: 'assistant',
      content: `Ask academic questions about ${dataset.institution.name}'s examinations, evaluated PDFs, subject trends, question-level rubric deductions, and student cohorts.`,
      timestamp: 'Now',
      sourceNote: askAiService.providerLabel,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: AskAiMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await askAiService.ask(trimmed, dataset);
      const aiMsg: AskAiMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: response.content,
        metrics: response.metrics,
        sourceNote: response.sourceNote,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      const errMsg: AskAiMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content:
          err instanceof Error
            ? `Unable to complete Gemini analysis: ${err.message}`
            : 'Unable to complete Gemini analysis right now.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sourceNote: 'Gemini API error',
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ask AI"
        description="Institutional academic query workspace powered by Gemini AI over your live evaluation and examination records."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Prompt Suggestions Sidebar */}
        <SectionCard
          className="lg:col-span-4"
          title="Suggested Academic Queries"
          subtitle="Click a query to inspect institutional records"
        >
          <div className="space-y-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendPrompt(prompt)}
                className="w-full text-left p-3 text-xs font-medium text-[#172033] bg-[#F6F9FB] border border-[#E7EDF1] hover:border-[#20AFBC] hover:text-[#151B2B] rounded-md transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </SectionCard>

        {/* Conversational Workspace */}
        <SectionCard className="lg:col-span-8 flex flex-col" noPadding>
          <div className="px-5 py-3.5 border-b border-[#E7EDF1] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquareText className="w-4 h-4 text-[#20AFBC]" />
              <span className="text-sm font-semibold text-[#151B2B]">
                Academic Intelligence Conversation
              </span>
            </div>
            <span className="text-[11px] text-[#788391]">{dataset.institution.name}</span>
          </div>

          {/* Message History */}
          <div className="p-5 space-y-4 min-h-[380px] max-h-[520px] overflow-y-auto bg-[#F6F9FB]/50">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-lg px-4 py-3 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#151B2B] text-white'
                      : 'bg-white border border-[#E7EDF1] text-[#172033]'
                  }`}
                >
                  <p>{msg.content}</p>

                  {msg.metrics && msg.metrics.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-[#E7EDF1]">
                      {msg.metrics.map((m) => (
                        <div key={m.label} className="bg-[#F6F9FB] px-2.5 py-2 rounded border border-[#E7EDF1]">
                          <p className="text-[10px] text-[#788391] truncate">{m.label}</p>
                          <p className="text-xs font-bold font-mono tabular-nums text-[#151B2B] mt-0.5 truncate">
                            {m.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.sourceNote && (
                    <p className="text-[10px] text-[#788391] mt-2.5">{msg.sourceNote}</p>
                  )}
                </div>
                <span className="text-[10px] text-[#788391] mt-1 px-1">{msg.timestamp}</span>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-[#788391]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#20AFBC]" />
                <span>Analysing institutional records with Gemini...</span>
              </div>
            )}
          </div>

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="p-4 border-t border-[#E7EDF1] bg-white flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about subject averages, weak concepts, or evaluated PDFs..."
              aria-label="Ask an academic question"
              className="flex-1 h-10 px-3.5 text-xs bg-[#F6F9FB] border border-[#E7EDF1] rounded-md text-[#172033] placeholder:text-[#788391] focus:bg-white focus:border-[#20AFBC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-[#20AFBC] hover:bg-[#1799A5] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </SectionCard>
      </div>
    </div>
  );
}
