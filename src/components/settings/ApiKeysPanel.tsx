import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { getAuthHeaders } from '../../services/authClient';

interface ApiKeySummary {
  id: string;
  name: string;
  institutionId: string;
  prefix: string;
  status: 'ACTIVE' | 'REVOKED';
  createdBy: string;
  createdAt: string;
  lastUsedAt?: string;
  requestCount: number;
}

export function ApiKeysPanel({ defaultInstitutionId }: { defaultInstitutionId?: string }) {
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [name, setName] = useState('');
  const [institutionId, setInstitutionId] = useState(defaultInstitutionId || 'inst_sankalp');
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadKeys = async () => {
    try {
      const res = await fetch('/api/developer/keys', { headers: getAuthHeaders() });
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.keys)) {
        setKeys(data.keys);
      }
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    void loadKeys();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/developer/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          name: name.trim() || 'Client ERP Key',
          institutionId: institutionId.trim() || 'inst_sankalp',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Failed to create API key.');
        return;
      }
      setNewlyCreatedKey(data.rawKey);
      setTestResult(null);
      setName('');
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create API key.');
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    try {
      const res = await fetch(`/api/developer/keys/${encodeURIComponent(keyId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        await loadKeys();
      }
    } catch {
      // Ignore
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white border border-[#E7EDF1] rounded-lg p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#20AFBC]" />
          <h3 className="text-sm font-semibold text-[#151B2B]">
            Client ERP API Keys (<code className="text-xs text-[#20AFBC]">/api/v1/*</code>)
          </h3>
        </div>
        <span className="text-[11px] text-[#788391]">Header: x-api-key</span>
      </div>

      <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Client name (e.g. Apex ERP)"
          className="h-9 px-3 text-xs border border-[#E7EDF1] rounded-md text-[#151B2B] focus:border-[#20AFBC] focus:outline-none"
        />
        <input
          type="text"
          value={institutionId}
          onChange={(e) => setInstitutionId(e.target.value)}
          placeholder="Institution ID (e.g. inst_sankalp)"
          className="h-9 px-3 text-xs border border-[#E7EDF1] rounded-md text-[#151B2B] focus:border-[#20AFBC] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="h-9 px-3 rounded-md bg-[#20AFBC] hover:bg-[#1799A5] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-55 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{loading ? 'Generating...' : 'Generate API Key'}</span>
        </button>
      </form>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {newlyCreatedKey && (
        <div className="p-3 rounded-md bg-[#F0FBF9] border border-[#99E2D8] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#0F766E]">
                Copy this API key now (shown once):
              </div>
              <code className="text-xs font-mono text-[#151B2B] break-all">{newlyCreatedKey}</code>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={testingKey}
                onClick={async () => {
                  setTestingKey(true);
                  setTestResult(null);
                  try {
                    const res = await fetch('/api/v1/exams', {
                      headers: { 'x-api-key': newlyCreatedKey },
                    });
                    const data = await res.json();
                    setTestResult(`HTTP ${res.status}: ${JSON.stringify(data, null, 2)}`);
                  } catch (err) {
                    setTestResult(err instanceof Error ? err.message : 'Test request failed');
                  } finally {
                    setTestingKey(false);
                  }
                }}
                className="px-2.5 py-1.5 rounded bg-[#20AFBC] hover:bg-[#1799A5] text-white text-xs font-medium disabled:opacity-55 cursor-pointer"
              >
                {testingKey ? 'Testing...' : 'Test API'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy(newlyCreatedKey)}
                className="px-2.5 py-1.5 rounded bg-white border border-[#E7EDF1] text-xs font-medium text-[#151B2B] inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
          {testResult && (
            <pre className="p-2.5 rounded bg-[#0F172A] text-emerald-300 text-[11px] overflow-x-auto font-mono max-h-40">
              {testResult}
            </pre>
          )}
        </div>
      )}

      <div className="divide-y divide-[#E7EDF1] border border-[#E7EDF1] rounded-md">
        {keys.length === 0 ? (
          <div className="p-3 text-xs text-[#788391]">No API keys generated yet.</div>
        ) : (
          keys.map((k) => (
            <div key={k.id} className="p-3 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-[#151B2B] flex items-center gap-2">
                  <span>{k.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      k.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {k.status}
                  </span>
                </div>
                <div className="text-[11px] text-[#788391] mt-0.5">
                  <code>{k.prefix}...</code> · {k.institutionId} · {k.requestCount} requests
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(k.prefix).catch(() => {});
                    setCopiedKeyId(k.id);
                    setTimeout(() => setCopiedKeyId(null), 1800);
                  }}
                  className="px-2.5 py-1 rounded border border-[#E7EDF1] text-[#151B2B] hover:bg-[#F6F9FB] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKeyId === k.id ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKeyId === k.id ? 'Copied' : 'Copy'}</span>
                </button>
                {k.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => void handleRevoke(k.id)}
                    className="px-2.5 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Revoke</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inline API Documentation */}
      <div className="pt-2 border-t border-[#E7EDF1] space-y-2">
        <div className="text-xs font-semibold text-[#151B2B]">
          Quick API Documentation (Base URL: <code className="text-[#20AFBC]">https://lakverseai.vercel.app/api/v1</code>)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2 rounded bg-[#F6F9FB] border border-[#E7EDF1]">
            <code className="font-semibold text-[#151B2B]">POST /api/v1/evaluate</code>
            <div className="text-[#788391] mt-0.5">Evaluate handwritten PDF (50 free pages on signup)</div>
          </div>
          <div className="p-2 rounded bg-[#F6F9FB] border border-[#E7EDF1]">
            <code className="font-semibold text-[#151B2B]">GET /api/v1/exams</code>
            <div className="text-[#788391] mt-0.5">List exams · Header: <code>x-api-key: lkv_live_...</code></div>
          </div>
          <div className="p-2 rounded bg-[#F6F9FB] border border-[#E7EDF1]">
            <code className="font-semibold text-[#151B2B]">GET /api/v1/evaluations</code>
            <div className="text-[#788391] mt-0.5">Fetch graded evaluation results</div>
          </div>
          <div className="p-2 rounded bg-[#F6F9FB] border border-[#E7EDF1]">
            <code className="font-semibold text-[#151B2B]">POST /api/v1/ask-ai</code>
            <div className="text-[#788391] mt-0.5">Query institutional AI assistant</div>
          </div>
        </div>
        <pre className="p-3 rounded bg-[#0F172A] text-slate-100 text-[11px] overflow-x-auto font-mono">
{`curl -X POST https://lakverseai.vercel.app/api/v1/evaluate \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: lkv_live_YOUR_KEY" \\
  -d '{"pdfBase64":"<BASE64_PDF>","examTitle":"Midterm","subjectName":"Physics","studentName":"Aarav"}'`}
        </pre>
      </div>
    </div>
  );
}
