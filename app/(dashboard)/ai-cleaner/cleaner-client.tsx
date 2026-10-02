/* eslint-disable react-hooks/set-state-in-effect -- sessionStorage restore must run once after mount */
"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { cleanWithAI, applyCleanMappingAction } from "./actions";

const CLEAN_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] as const;

const MODEL_LABELS: Record<string, string> = {
  "openai/gpt-oss-120b": "GPT-OSS 120B via Groq (most accurate)",
  "openai/gpt-oss-20b": "GPT-OSS 20B via Groq (fastest)",
};

export function CleanerClient({
  rawData
}: {
  rawData: { universities: string[], faculties: string[] }
}) {
  const [activeTab, setActiveTab] = useState<"University" | "Faculty">("University");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string> | null>(null);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);

  // Track which original strings the user wants to apply changes to
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(new Set());
  // Manual overrides for proposed values (user edits win over AI output)
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string, type: "success" | "error" } | null>(null);

  // AI controls (persisted per tab session)
  const [model, setModel] = useState<string>(CLEAN_MODELS[0]);
  const [temperature, setTemperature] = useState(0);
  const [strict, setStrict] = useState(true);
  const [extraInstructions, setExtraInstructions] = useState("");

  useEffect(() => {
    try {
      const savedModel = sessionStorage.getItem("cleaner_model");
      if (savedModel && (CLEAN_MODELS as readonly string[]).includes(savedModel)) setModel(savedModel);
      const savedTemp = sessionStorage.getItem("cleaner_temp");
      if (savedTemp !== null && savedTemp !== "") setTemperature(Math.min(1, Math.max(0, Number(savedTemp) || 0)));
      const savedStrict = sessionStorage.getItem("cleaner_strict");
      if (savedStrict !== null) setStrict(savedStrict === "1");
      const savedExtra = sessionStorage.getItem("cleaner_extra");
      if (savedExtra) setExtraInstructions(savedExtra);
    } catch {
      /* storage unavailable — keep defaults */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem("cleaner_model", model);
      sessionStorage.setItem("cleaner_temp", String(temperature));
      sessionStorage.setItem("cleaner_strict", strict ? "1" : "0");
      sessionStorage.setItem("cleaner_extra", extraInstructions);
    } catch {
      /* storage unavailable — ignore */
    }
  }, [model, temperature, strict, extraInstructions]);

  const activeData = activeTab === "University" ? rawData.universities : rawData.faculties;
  const effectiveOf = (original: string) => overrides[original] ?? mapping?.[original] ?? original;

  const runClean = async (inputs: string[]) => {
    return cleanWithAI(inputs, {
      model,
      temperature,
      strict,
      extraInstructions,
      column: activeTab,
    });
  };

  const handleClean = async () => {
    setIsProcessing(true);
    setMapping(null);
    setMessage(null);
    setApprovedKeys(new Set());
    setOverrides({});

    try {
      const result = await runClean(activeData);

      if (!result.success || !result.data) {
        setMessage({ text: result.error || "Unknown AI error", type: "error" });
        return;
      }

      setMapping(result.data);

      // By default, approve all mappings where the proposed value is different from the original
      const defaultApproved = new Set<string>();
      Object.entries(result.data).forEach(([original, proposed]) => {
        if (original !== proposed) {
          defaultApproved.add(original);
        }
      });
      setApprovedKeys(defaultApproved);
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to process with AI";
      setMessage({ text: errorMsg, type: "error" });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRetryOne = async (original: string) => {
    setRetryingKey(original);
    setMessage(null);
    try {
      const result = await runClean([original]);
      if (!result.success || !result.data) {
        setMessage({ text: result.error || "Unknown AI error", type: "error" });
        return;
      }
      const proposed = result.data[original];
      if (typeof proposed === "string" && proposed.trim() !== "") {
        setMapping((prev) => ({ ...(prev || {}), [original]: proposed }));
        // Clear any manual override so the fresh AI value shows, then approve if changed
        setOverrides((prev) => {
          const next = { ...prev };
          delete next[original];
          return next;
        });
        setApprovedKeys((prev) => {
          const next = new Set(prev);
          if (proposed !== original) next.add(original);
          else next.delete(original);
          return next;
        });
      } else {
        setMessage({ text: `AI returned no usable value for "${original}".`, type: "error" });
      }
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to process with AI";
      setMessage({ text: errorMsg, type: "error" });
    } finally {
      setRetryingKey(null);
    }
  };

  const handleEditProposed = (original: string, edited: string) => {
    setOverrides((prev) => ({ ...prev, [original]: edited }));
    // Editing auto-approves when the value differs from the original
    setApprovedKeys((prev) => {
      const next = new Set(prev);
      if (edited !== original) next.add(original);
      else next.delete(original);
      return next;
    });
  };

  const toggleApproval = (key: string) => {
    setApprovedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = async () => {
    if (!mapping) return;
    
    setIsApplying(true);
    setMessage(null);
    
    try {
      // Build a subset of the mapping that only includes approved keys,
      // using manual overrides where the user edited the proposed value
      const finalMapping: Record<string, string> = {};
      approvedKeys.forEach(key => {
        const effective = effectiveOf(key);
        if (mapping[key] !== undefined && effective !== key && effective.trim() !== "") {
          finalMapping[key] = effective;
        }
      });

      if (Object.keys(finalMapping).length === 0) {
        setMessage({ text: "No changes selected to apply.", type: "error" });
        setIsApplying(false);
        return;
      }

      const res = await applyCleanMappingAction(activeTab, finalMapping);
      if (res.success) {
        setMessage({ text: `Successfully updated ${res.updatedCount} cells in the main sheet!`, type: "success" });
        setMapping(null);
        setApprovedKeys(new Set());
        setOverrides({});
      }
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : "Failed to apply changes";
      setMessage({ text: errorMsg, type: "error" });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel hud-ring noise-overlay mesh-violet animate-rise flex flex-wrap items-center gap-2 p-2">
        {(["University", "Faculty"] as const).map((tab) => {
          const count = tab === "University" ? rawData.universities.length : rawData.faculties.length;
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setMapping(null); setMessage(null); setApprovedKeys(new Set()); setOverrides({}); }}
              className={`relative rounded-lg px-4 py-2 text-sm font-semibold transition-all duration-200 active:scale-95 ${
                active ? "text-white" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"
              }`}
            >
              {active && (
                <span className="absolute inset-0 rounded-lg bg-gradient-to-r from-rose-600/40 to-rose-900/30 shadow-[0_0_18px_-6px_rgb(225_29_72/0.7)]" />
              )}
              <span className="relative">
                {tab} <span className={active ? "text-rose-300" : "text-zinc-600"}>({count})</span>
              </span>
            </button>
          );
        })}
        <button
          onClick={handleClean}
          disabled={isProcessing || isApplying || activeData.length === 0}
          className="btn-blood ml-auto h-9 px-5"
        >
          {isProcessing ? "Processing with AI..." : `Clean ${activeTab === "Faculty" ? "Faculties" : "Universities"}`}
        </button>
      </div>

      <details className="glass-panel animate-rise group px-4 py-3">
        <summary className="cursor-pointer list-none text-sm font-semibold text-zinc-300 transition-colors hover:text-white">
          <span className="mr-2 inline-block transition-transform duration-200 group-open:rotate-90">▸</span>
          AI Controls
          <span className="ml-2 text-xs font-normal text-zinc-500">
            {model === "openai/gpt-oss-20b" ? "20B" : "120B"} · temp {temperature.toFixed(2)} · {strict ? "strict" : "flexible"}{extraInstructions.trim() ? " · custom rules" : ""}
          </span>
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Model</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="field-dark focus:field-dark-focus py-1.5"
            >
              {CLEAN_MODELS.map((m) => (
                <option key={m} value={m}>
                  {MODEL_LABELS[m] ?? m}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col">
            <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Temperature · <span className="font-mono text-zinc-300">{temperature.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="mt-2.5 w-full accent-rose-600"
            />
            <span className="mt-1 text-[11px] text-zinc-600">0 = deterministic · higher = more creative</span>
          </div>
          <div className="flex items-center gap-2.5 pt-5">
            <input
              type="checkbox"
              id="cleaner-strict"
              checked={strict}
              onChange={(e) => setStrict(e.target.checked)}
              className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-rose-500 checked:bg-rose-600 checked:shadow-[0_0_10px_-2px_rgb(225_29_72/0.8)]"
            />
            <label htmlFor="cleaner-strict" className="cursor-pointer text-[13px] text-zinc-300">
              Strict mode
              <span className="block text-[11px] text-zinc-600">Only map to known names, leave the rest untouched</span>
            </label>
          </div>
        </div>
        <div className="mt-4 flex flex-col">
          <label className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Custom rules <span className="font-normal normal-case text-zinc-600">(optional, appended to the AI prompt)</span>
          </label>
          <textarea
            value={extraInstructions}
            onChange={(e) => setExtraInstructions(e.target.value)}
            rows={3}
            placeholder={'e.g. "MTI" always means "Mansoura Technical Institute". Never merge "Higher Institute" entries with universities.'}
            className="field-dark focus:field-dark-focus resize-y py-2 placeholder:text-zinc-600"
          />
        </div>
      </details>

      {message && (
        <div className={`rounded-xl border p-4 text-sm font-medium animate-pop ${message.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}>
          {message.text}
        </div>
      )}

      {mapping && (
        <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] bg-black/40 p-4">
            <h3 className="text-sm font-semibold text-zinc-200">Proposed Standardization</h3>
            <button
              onClick={handleApply}
              disabled={isApplying || approvedKeys.size === 0}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-[0.625rem] bg-emerald-500 px-4 text-sm font-semibold text-white shadow-[0_0_20px_-6px_rgb(16_185_129/0.7)] transition-all duration-150 hover:brightness-110 active:translate-y-px active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
            >
              {isApplying ? "Applying..." : `Apply ${approvedKeys.size} Approved Changes`}
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            <table className="table-shell text-left">
              <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/40 text-xs uppercase text-zinc-500 backdrop-blur-xl">
                <tr>
                  <th className="w-12 bg-black/40 px-4 py-3 text-center font-semibold">Approve</th>
                  <th className="bg-black/40 px-4 py-3 font-semibold">Original Value</th>
                  <th className="bg-black/40 px-4 py-3 font-semibold text-emerald-400">Proposed Standardization</th>
                  <th className="w-16 bg-black/40 px-4 py-3 text-center font-semibold">Retry</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(mapping).map((original) => {
                  const effective = effectiveOf(original);
                  // Hide untouched identical mappings to save space; always show user edits
                  if (effective === original && overrides[original] === undefined) return null;

                  const isRetrying = retryingKey === original;
                  return (
                    <tr key={original} className="row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03]">
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={approvedKeys.has(original)}
                          onChange={() => toggleApproval(original)}
                          className="h-4 w-4 cursor-pointer appearance-none rounded border border-white/20 bg-black/50 transition-all checked:border-rose-500 checked:bg-rose-600 checked:shadow-[0_0_10px_-2px_rgb(225_29_72/0.8)]"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-[13px] text-zinc-500">{original}</td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={effective}
                          onChange={(e) => handleEditProposed(original, e.target.value)}
                          title="Edit the proposed value manually"
                          className={`w-full min-w-[160px] rounded-lg border bg-black/50 px-2 py-1 font-mono text-[13px] text-zinc-100 outline-none transition-colors placeholder:text-zinc-700 focus:border-rose-500/60 ${overrides[original] !== undefined ? "border-amber-500/50" : "border-white/10"}`}
                        />
                        {overrides[original] !== undefined && (
                          <span className="mt-0.5 block text-[11px] text-amber-400/90">edited by you</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRetryOne(original)}
                          disabled={isRetrying || isProcessing}
                          title={`Re-run AI for "${original}" only`}
                          className="rounded-lg p-1.5 text-zinc-500 transition-all hover:bg-white/[0.06] hover:text-rose-300 active:scale-95 disabled:opacity-50"
                        >
                          <RotateCcw className={`h-4 w-4 ${isRetrying ? "animate-spin" : ""}`} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
