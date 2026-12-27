import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  FileCheck2,
  KeyRound,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

interface LandingPageProps {
  onGetStarted: () => void;
}

const CURL_EVALUATE_SNIPPET = `curl -X POST https://lakverseai.vercel.app/api/v1/evaluate \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: lkv_live_YOUR_API_KEY" \\
  -d '{
    "pdfBase64": "<BASE64_PDF>",
    "fileName": "student-01.pdf",
    "examTitle": "Midterm Physics",
    "subjectName": "Physics",
    "studentName": "Aarav Sharma",
    "rubricInstructions": "Award step marks for formulas and units."
  }'`;

const JS_SNIPPET = `const res = await fetch('https://lakverseai.vercel.app/api/v1/evaluate', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': process.env.LAKVERSE_API_KEY,
  },
  body: JSON.stringify({
    pdfBase64,
    examTitle: 'Midterm Physics',
    subjectName: 'Physics',
    studentName: 'Aarav Sharma',
  }),
});
const result = await res.json();`;

export const LandingPage: React.FC<LandingPageProps> = ({ onGetStarted }) => {
  const [showApiModal, setShowApiModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'curl' | 'js'>('curl');
  const [copied, setCopied] = useState(false);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center font-bold text-slate-950 text-sm">
              L
            </div>
            <span className="font-semibold text-lg tracking-tight text-white">
              Lakverse<span className="text-indigo-400">.ai</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowApiModal(true)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition cursor-pointer"
            >
              ERP API Docs
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-500 hover:bg-indigo-400 text-white transition cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-medium mb-6">
            <Sparkles className="w-3.5 h-3.5" />
            AI Handwritten Answer-Sheet Evaluation &amp; Institutional ERP
          </div>

          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight text-white max-w-4xl mx-auto leading-tight">
            Grade Handwritten Exams in Seconds—or Plug Into Your{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-cyan-300">
              Existing Class ERP
            </span>
          </h1>

          <p className="mt-6 text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Run your complete institution portal on Lakverse.ai, or integrate our
            versioned REST API (<code className="text-indigo-300">/api/v1/*</code>) directly into
            your existing school or coaching ERP.
          </p>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={onGetStarted}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-base shadow-lg shadow-indigo-500/25 transition cursor-pointer"
            >
              Get Started on Lakverse
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowApiModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-base transition cursor-pointer"
            >
              <Code2 className="w-4 h-4 text-cyan-400" />
              Use API for Existing Class ERP
            </button>
          </div>
        </section>

        {/* Feature Cards */}
        <section className="max-w-6xl mx-auto px-6 pb-20 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <FileCheck2 className="w-8 h-8 text-indigo-400 mb-4" />
            <h3 className="text-lg font-semibold text-white">Gemini PDF Evaluation</h3>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Upload handwritten student answer sheets with question papers &amp; marking
              schemes to get question-wise marks, step-by-step feedback, and annotated PDFs.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <Layers className="w-8 h-8 text-cyan-400 mb-4" />
            <h3 className="text-lg font-semibold text-white">Full Institution Portal</h3>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Manage exams, students, teachers, credits, and review queues in one multi-tenant
              dashboard with real-time Firebase &amp; server sync.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800">
            <KeyRound className="w-8 h-8 text-emerald-400 mb-4" />
            <h3 className="text-lg font-semibold text-white">Sellable ERP REST API</h3>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Issue scoped <code className="text-emerald-300">lkv_live_...</code> API keys and
              connect any existing class ERP to <code className="text-emerald-300">/api/v1/evaluate</code>,{' '}
              <code className="text-emerald-300">/api/v1/exams</code>, and{' '}
              <code className="text-emerald-300">/api/v1/ask-ai</code>.
            </p>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        Lakverse.ai · AI Examination Evaluation &amp; Institutional ERP API
      </footer>

      {/* ERP API Docs Modal */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Terminal className="w-5 h-5 text-cyan-400" />
                <h2 className="text-xl font-bold text-white">
                  Lakverse.ai ERP API (v1)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">Authentication</div>
                  <p className="text-slate-400 mt-1">
                    Pass your API key via <code className="text-cyan-300">x-api-key: lkv_live_...</code>{' '}
                    or <code className="text-cyan-300">Authorization: Bearer lkv_live_...</code>.
                    Sign in to generate or revoke keys via{' '}
                    <code className="text-indigo-300">POST /api/developer/keys</code>.
                  </p>
                </div>
              </div>

              <div>
                <div className="font-semibold text-white mb-2 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-400" />
                  Available Endpoints
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    ['GET /api/v1/health', 'Service & Gemini status'],
                    ['POST /api/v1/evaluate', 'Evaluate handwritten PDF'],
                    ['GET /api/v1/exams', 'List institution exams'],
                    ['POST /api/v1/exams', 'Create an exam'],
                    ['GET /api/v1/evaluations', 'Fetch evaluation records'],
                    ['POST /api/v1/ask-ai', 'Institutional AI query'],
                  ].map(([ep, desc]) => (
                    <div
                      key={ep}
                      className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <code className="text-cyan-300 font-mono">{ep}</code>
                      <span className="text-slate-400 text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('curl')}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        activeTab === 'curl'
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      cURL
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('js')}
                      className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                        activeTab === 'js'
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      JavaScript / Node
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(activeTab === 'curl' ? CURL_EVALUATE_SNIPPET : JS_SNIPPET)
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 overflow-x-auto font-mono">
                  {activeTab === 'curl' ? CURL_EVALUATE_SNIPPET : JS_SNIPPET}
                </pre>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowApiModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowApiModal(false);
                    onGetStarted();
                  }}
                  className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-sm cursor-pointer"
                >
                  Sign In to Generate API Key
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
